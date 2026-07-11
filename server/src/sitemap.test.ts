import { describe, expect, it } from "vitest";
import type { Auction } from "@nga/shared";
import { InMemoryRepo } from "./db/memoryRepo.js";
import { collectUrls, render } from "./sitemap.js";

function auction(date: string, status: Auction["status"]): Auction {
  return {
    date,
    lotNumber: 1,
    status,
    item: { title: "Lot", description: "…", imageUrl: `/lots/${date}.webp` },
    opensAt: `${date}T12:00:00.000Z`,
    closesAt: `${date}T12:00:00.000Z`,
    participantCount: 0,
    eligibleCount: 0,
  };
}

describe("sitemap", () => {
  it("lists the static brand pages and excludes /me", async () => {
    const urls = await collectUrls(new InMemoryRepo());
    const locs = urls.map((u) => u.loc);
    for (const p of ["/", "/history", "/leaderboard", "/about", "/privacy", "/terms"]) {
      expect(locs).toContain(`http://localhost:8090${p}`);
    }
    expect(locs.some((l) => l.endsWith("/me"))).toBe(false);
  });

  it("includes the live lot and every finished lot, with a lastmod", async () => {
    const repo = new InMemoryRepo();
    await repo.finalizeAuction(auction("2026-07-06", "CLOSED"));
    await repo.finalizeAuction(auction("2026-07-07", "VOID"));
    await repo.finalizeAuction(auction("2026-07-08", "ACTIVE"));

    const urls = await collectUrls(repo);
    const byLoc = new Map(urls.map((u) => [u.loc, u]));

    for (const date of ["2026-07-06", "2026-07-07", "2026-07-08"]) {
      const u = byLoc.get(`http://localhost:8090/lot/${date}`);
      expect(u, `lot ${date} present`).toBeDefined();
      expect(u?.lastmod).toBe(date);
    }
  });

  it("does not list queued (unrevealed) lots", async () => {
    const repo = new InMemoryRepo();
    await repo.finalizeAuction(auction("2026-07-08", "ACTIVE"));
    // A future/queued lot has no auction row yet, so it must never appear.
    const locs = (await collectUrls(repo)).map((u) => u.loc);
    expect(locs).not.toContain("http://localhost:8090/lot/2026-07-09");
  });

  it("renders well-formed sitemap XML", async () => {
    const xml = render(await collectUrls(new InMemoryRepo()));
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>/);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<loc>http://localhost:8090/</loc>");
    expect(xml.trimEnd()).toMatch(/<\/urlset>$/);
  });
});
