import { dirname, resolve } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import express, { Router, type Request, type Response } from "express";
import { config } from "./config.js";
import type { Repo } from "./db/repo.js";
import { log } from "./log.js";

const here = dirname(fileURLToPath(import.meta.url));
const localLotsDir = resolve(here, "../../content/lots");

// One year, immutable — a lot image never changes once revealed.
const CACHE_CONTROL = "public, max-age=604800, immutable";

/** "/lots/foo.webp" -> "foo.webp" (null for anything else). */
function fileOf(imageUrl: string | undefined): string | null {
  if (!imageUrl?.startsWith("/lots/")) return null;
  const file = imageUrl.slice("/lots/".length);
  return file.includes("/") ? null : file;
}

// Filenames are operator-chosen slugs; anything fancier is rejected outright,
// which also rules out path traversal into the local dir or the S3 prefix.
const SAFE_FILE = /^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9]+)+$/;

/**
 * Reveal gate: a lot image may be served ONLY once its lot has been auctioned —
 * i.e. it belongs to the currently ACTIVE auction or a finished (CLOSED/VOID)
 * one. Queued lots and files nobody has heard of 404, so tomorrow's lot cannot
 * be fetched early even by someone who can guess its filename.
 *
 * Once revealed, always revealed, so the set only grows. On a miss we re-read
 * the repo (throttled) so the image of a lot that just went live is visible
 * without a restart.
 */
export function createRevealGate(repo: Repo, throttleMs = 10_000) {
  const revealed = new Set<string>();
  let lastRefresh = 0;
  let inFlight: Promise<void> | null = null;

  async function refresh(): Promise<void> {
    const active = await repo.getActiveAuction();
    const activeFile = fileOf(active?.item.imageUrl);
    if (activeFile) revealed.add(activeFile);

    let cursor: string | null = null;
    do {
      const page = await repo.listDoneAuctions(100, cursor);
      for (const a of page.items) {
        const f = fileOf(a.item.imageUrl);
        if (f) revealed.add(f);
      }
      cursor = page.cursor;
    } while (cursor);
  }

  return {
    async isRevealed(file: string): Promise<boolean> {
      if (revealed.has(file)) return true;
      if (!inFlight && Date.now() - lastRefresh >= throttleMs) {
        inFlight = refresh()
          .catch((err) => log.error("lot reveal-gate refresh failed", err))
          .finally(() => {
            lastRefresh = Date.now();
            inFlight = null;
          });
      }
      if (inFlight) await inFlight;
      return revealed.has(file);
    },
  };
}

async function serveFromS3(bucket: string, file: string, res: Response): Promise<void> {
  const s3 = s3Client();
  try {
    const obj = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: `lots/${file}` }));
    res.setHeader("Cache-Control", CACHE_CONTROL);
    if (obj.ContentType) res.setHeader("Content-Type", obj.ContentType);
    if (obj.ContentLength !== undefined) res.setHeader("Content-Length", String(obj.ContentLength));
    (obj.Body as Readable).pipe(res);
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name === "NoSuchKey" || name === "NotFound") {
      res.status(404).json({ error: "not found" });
      return;
    }
    throw err;
  }
}

let _s3: S3Client | null = null;
function s3Client(): S3Client {
  _s3 ??= new S3Client({ region: config.awsRegion });
  return _s3;
}

/**
 * GET /lots/<file> — lot images, gated by the reveal rule above.
 *
 * The bytes come from S3 (`CONTENT_BUCKET`, key `lots/<file>`) when configured
 * — the production path, where content is uploaded by hand and never committed
 * — otherwise from the local content/lots/ directory (dev).
 */
export function createLotsRouter(repo: Repo): Router {
  const gate = createRevealGate(repo);
  const router = Router();

  if (config.isProd && !config.contentBucket) {
    log.warn(
      "CONTENT_BUCKET is unset in production — serving lot images from the local content/ dir, which is empty in CI-built images",
    );
  }

  const localStatic = express.static(localLotsDir, {
    immutable: true,
    maxAge: "7d",
    fallthrough: true,
  });

  router.get("/:file", (req: Request<Record<string, string>>, res: Response, next) => {
    const file = req.params.file ?? "";
    if (!SAFE_FILE.test(file)) {
      res.status(404).json({ error: "not found" });
      return;
    }
    gate
      .isRevealed(file)
      .then((ok) => {
        if (!ok) {
          res.status(404).json({ error: "not found" });
          return;
        }
        if (config.contentBucket) return serveFromS3(config.contentBucket, file, res);
        req.url = `/${file}`;
        localStatic(req, res, next);
      })
      .catch(next);
  });

  return router;
}
