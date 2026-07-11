import { type Express, type Request, type Response } from "express";
import { config } from "./config.js";
import { repo as defaultRepo } from "./db/index.js";
import type { Repo } from "./db/repo.js";
import { log } from "./log.js";

// Public, crawlable pages. Personal/auth-gated routes (/me) and lot images are
// intentionally excluded.
const STATIC_PATHS = ["/", "/history", "/leaderboard", "/about", "/privacy", "/terms"] as const;

const PAGE_SIZE = 100; // mirrors the reveal gate's pagination in lots.ts
const MAX_LOTS = 20_000; // safety cap (~54 years of daily lots) so a bad cursor can't loop forever
const CACHE_TTL_MS = 60 * 60 * 1000; // 1h — a new lot is revealed at most once a day

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface SitemapUrl {
  loc: string;
  lastmod?: string; // yyyy-mm-dd (W3C date), valid <lastmod>
}

/** Static brand pages + every revealed lot page (today's live lot and all finished ones). */
export async function collectUrls(repo: Repo): Promise<SitemapUrl[]> {
  const urls: SitemapUrl[] = STATIC_PATHS.map((p) => ({ loc: `${config.publicUrl}${p}` }));

  const active = await repo.getActiveAuction();
  if (active) urls.push({ loc: `${config.publicUrl}/lot/${active.date}`, lastmod: active.date });

  let cursor: string | null = null;
  let count = 0;
  do {
    const page = await repo.listDoneAuctions(PAGE_SIZE, cursor);
    for (const it of page.items) {
      urls.push({ loc: `${config.publicUrl}/lot/${it.date}`, lastmod: it.date });
      if (++count >= MAX_LOTS) return urls;
    }
    cursor = page.cursor;
  } while (cursor);

  return urls;
}

export function render(urls: SitemapUrl[]): string {
  const body = urls
    .map((u) => {
      const lastmod = u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : "";
      return `  <url>\n    <loc>${xmlEscape(u.loc)}</loc>${lastmod}\n  </url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

let cache: { xml: string; at: number } | null = null;

/**
 * Serve /sitemap.xml and /robots.txt. Must be mounted before the SPA fallback in
 * static.ts, whose catch-all would otherwise return HTML for these paths.
 */
export function mountSitemap(app: Express, repo: Repo = defaultRepo): void {
  app.get("/sitemap.xml", (_req: Request, res: Response) => {
    void (async () => {
      try {
        if (!cache || Date.now() - cache.at > CACHE_TTL_MS) {
          cache = { xml: render(await collectUrls(repo)), at: Date.now() };
        }
        res
          .status(200)
          .type("application/xml")
          .set("Cache-Control", "public, max-age=3600")
          .send(cache.xml);
      } catch (err) {
        log.error("sitemap generation failed", err);
        res.status(500).type("text/plain").send("sitemap unavailable");
      }
    })();
  });

  app.get("/robots.txt", (_req: Request, res: Response) => {
    res
      .status(200)
      .type("text/plain")
      .set("Cache-Control", "public, max-age=86400")
      .send(`User-agent: *\nAllow: /\nDisallow: /me\n\nSitemap: ${config.publicUrl}/sitemap.xml\n`);
  });
}
