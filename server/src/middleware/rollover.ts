import type { NextFunction, Request, Response } from "express";
import { repo } from "../db/index.js";
import { runRollover } from "../domain/rollover.js";
import { log } from "../log.js";

// In-process single-flight + throttle. The conditional close guards correctness
// across processes; this just avoids hammering DynamoDB when many requests
// arrive at once (there's only ever one instance anyway).
let inFlight: Promise<void> | null = null;
let lastCheck = 0;
const THROTTLE_MS = 10_000;

export async function maybeRollover(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastCheck < THROTTLE_MS) return;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      await runRollover(repo);
    } catch (err) {
      log.error("rollover failed", err);
    } finally {
      lastCheck = Date.now();
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Lazy rollover: runs before handling any request if the window has turned. */
export function rolloverMiddleware(_req: Request, _res: Response, next: NextFunction): void {
  // Fire-and-forget the throttled check, but await the in-flight run so a request
  // arriving right at rollover sees the fresh auction.
  maybeRollover()
    .then(() => next())
    .catch(() => next());
}
