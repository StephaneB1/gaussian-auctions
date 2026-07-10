import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Express, type Request, type Response } from "express";
import { repo } from "./db/index.js";
import { config } from "./config.js";
import { log } from "./log.js";

const here = dirname(fileURLToPath(import.meta.url));
const clientDir = process.env.CLIENT_DIR || resolve(here, "../../client/dist");
const indexPath = resolve(clientDir, "index.html");

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface Og {
  title: string;
  description: string;
  url: string;
  image?: string; // absolute URL
}

function ogBlock(og: Og): string {
  const t = esc(og.title);
  const d = esc(og.description);
  const u = esc(og.url);
  const tags = [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${u}" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
  ];
  if (og.image) {
    tags.push(`<meta property="og:image" content="${esc(og.image)}" />`);
    tags.push(`<meta name="twitter:card" content="summary_large_image" />`);
  } else {
    tags.push(`<meta name="twitter:card" content="summary" />`);
  }
  return tags.join("\n    ");
}

/**
 * Serve the built SPA. For /lot/:date we inject per-lot OG tags (title = item
 * name) so shared links unfurl nicely. Everything else gets brand-level tags.
 */
export function mountStatic(app: Express): void {
  if (!existsSync(indexPath)) {
    log.warn(`client build not found at ${clientDir} — did you run \`npm run build\`?`);
    app.get("/", (_req, res) => res.status(200).send("Client not built. Run `npm run build`."));
    return;
  }

  // Strip the static title/description so injected OG tags are authoritative
  // (no duplicate <title>).
  const template = readFileSync(indexPath, "utf8")
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+name="description"[^>]*>\s*/i, "");
  const inject = (og: Og) => template.replace("</head>", `    ${ogBlock(og)}\n  </head>`);

  // Hashed assets — long cache.
  app.use(
    "/assets",
    express.static(resolve(clientDir, "assets"), { immutable: true, maxAge: "1y" }),
  );
  // Other static files (favicon, etc.).
  app.use(express.static(clientDir, { index: false }));

  const defaultOg: Og = {
    title: config.brandName,
    description: "One absurd item a day. Bid what you think the crowd thinks it's worth.",
    url: config.publicUrl,
    // Static brand banner (client/public/og-banner.png → served at the root) so
    // links unfurl with a large image card instead of a bare summary.
    image: `${config.publicUrl}/og-banner.png`,
  };

  const lotHandler = async (req: Request<Record<string, string>>, res: Response) => {
    const date = req.params.date ?? "";
    let og = defaultOg;
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const a = await repo.getAuction(date).catch(() => null);
      if (a) {
        og = {
          title: `${config.brandName} — Lot #${a.lotNumber}: ${a.item.title}`,
          description: a.item.description,
          url: `${config.publicUrl}/lot/${date}`,
          // The lot's own art once it's revealed; otherwise fall back to the
          // brand banner so the share still carries a large image.
          image: a.item.imageUrl ? `${config.publicUrl}${a.item.imageUrl}` : defaultOg.image,
        };
      }
    }
    res.status(200).type("html").send(inject(og));
  };

  app.get("/lot/:date", (req, res) => {
    void lotHandler(req, res);
  });

  // SPA fallback for all other non-API GET routes.
  app.get(/^(?!\/(api|internal|healthz|assets)).*/, (_req, res) => {
    res.status(200).type("html").send(inject(defaultOg));
  });
}
