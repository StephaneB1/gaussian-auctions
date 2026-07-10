import { beforeEach, describe, expect, it } from "vitest";
import type { Auction, Bid, Item } from "@nga/shared";
import { InMemoryRepo } from "../db/memoryRepo.js";
import { runRollover } from "./rollover.js";

const NOW = new Date("2026-07-05T12:30:00.000Z");

function activeAuction(): Auction {
  return {
    date: "2026-07-04",
    lotNumber: 1,
    status: "ACTIVE",
    item: { title: "A jar of fog", description: "Discontinued mountain.", emoji: "🫙" },
    opensAt: "2026-07-04T12:00:00.000Z",
    closesAt: "2026-07-05T12:00:00.000Z", // already past NOW
    participantCount: 0,
    eligibleCount: 0,
  };
}

function bid(
  userId: string,
  amount: number,
  isGuest = false,
  createdAt = "2026-07-04T13:00:00.000Z",
): Bid {
  return { userId, displayName: userId, amount, createdAt, updatedAt: createdAt, isGuest };
}

function queuedItem(id: string, sortKey: string): Item {
  return { id, title: `Item ${id}`, description: "…", emoji: "📦", status: "QUEUED", sortKey };
}

async function seed(repo: InMemoryRepo, bids: Bid[]) {
  await repo.finalizeAuction(activeAuction()); // put it as ACTIVE
  repo.auctions.get("2026-07-04")!.status = "ACTIVE";
  repo.bids.set("2026-07-04", bids);
  await repo.putItem(queuedItem("next1", "0002"));
  await repo.putItem(queuedItem("next2", "0003"));
  await repo.setLotSeq(1);
}

describe("runRollover", () => {
  let repo: InMemoryRepo;
  beforeEach(() => {
    repo = new InMemoryRepo();
  });

  it("closes + scores the auction and activates the next item", async () => {
    await seed(repo, [
      bid("A", 10),
      bid("B", 20),
      bid("guest:x", 1_000_000, true), // excluded
    ]);

    const res = await runRollover(repo, NOW);
    expect(res.changed).toBe(true);

    const closed = await repo.getAuction("2026-07-04");
    expect(closed!.status).toBe("CLOSED");
    expect(closed!.stats!.crowdPrice).toBe(15); // median(10,20) — guest ignored
    expect(closed!.participantCount).toBe(3);
    expect(closed!.eligibleCount).toBe(2);
    expect(closed!.top10!.length).toBe(2);
    expect(closed!.top10!.some((t) => t.userId === "guest:x")).toBe(false);

    // B (20, closer to 15) wins; gets +50 rank bonus + 1 participation.
    const b = await repo.getUser("B");
    const a = await repo.getUser("A");
    expect(b!.wins).toBe(1);
    expect(b!.totalPoints).toBeGreaterThan(a!.totalPoints);
    expect(b!.auctionsPlayed).toBe(1);

    // Next auction is live.
    const active = await repo.getActiveAuction();
    expect(active!.date).toBe("2026-07-05");
    expect(active!.lotNumber).toBe(2);
  });

  it("is idempotent: a second run does not double-count points", async () => {
    await seed(repo, [bid("A", 10), bid("B", 20)]);
    await runRollover(repo, NOW);
    const before = (await repo.getUser("B"))!.totalPoints;

    const res2 = await runRollover(repo, NOW);
    expect(res2.changed).toBe(false);
    expect((await repo.getUser("B"))!.totalPoints).toBe(before);
    // Still exactly one active auction.
    const actives = [...repo.auctions.values()].filter((x) => x.status === "ACTIVE");
    expect(actives.length).toBe(1);
    expect(actives[0]!.date).toBe("2026-07-05");
  });

  it("two concurrent rollovers score exactly once", async () => {
    await seed(repo, [bid("A", 10), bid("B", 20)]);
    await Promise.all([runRollover(repo, NOW), runRollover(repo, NOW)]);
    // Points counted once despite two concurrent runs.
    expect((await repo.getUser("B"))!.auctionsPlayed).toBe(1);
    expect([...repo.auctions.values()].filter((x) => x.status === "ACTIVE").length).toBe(1);
  });

  it("marks the auction VOID when there are no eligible bids, still activates next", async () => {
    await seed(repo, [bid("guest:x", 999, true)]); // guest only
    await runRollover(repo, NOW);

    const voided = await repo.getAuction("2026-07-04");
    expect(voided!.status).toBe("VOID");
    expect(voided!.stats).toBeUndefined();
    expect(voided!.eligibleCount).toBe(0);
    expect(voided!.participantCount).toBe(1);

    // The show goes on.
    expect((await repo.getActiveAuction())!.date).toBe("2026-07-05");
  });

  it("rewrites the cached leaderboards", async () => {
    await seed(repo, [bid("A", 10), bid("B", 20)]);
    await runRollover(repo, NOW);
    const lb = await repo.getLeaderboard("alltime");
    expect(lb!.length).toBe(2);
    expect(lb![0]!.userId).toBe("B"); // higher points first
    expect(lb![0]!.rank).toBe(1);
    const monthly = await repo.getLeaderboard("2026-07");
    expect(monthly!.length).toBe(2);
  });
});
