import { describe, expect, it } from "vitest";
import type { Auction, Item } from "@nga/shared";
import { InMemoryRepo } from "./db/memoryRepo.js";
import { createRevealGate } from "./lots.js";

function auction(date: string, status: Auction["status"], image?: string): Auction {
  return {
    date,
    lotNumber: 1,
    status,
    item: {
      title: "Lot",
      description: "…",
      imageUrl: image ? `/lots/${image}` : undefined,
    },
    opensAt: `${date}T12:00:00.000Z`,
    closesAt: `${date}T12:00:00.000Z`,
    participantCount: 0,
    eligibleCount: 0,
  };
}

function queuedItem(id: string, image: string): Item {
  return {
    id,
    title: id,
    description: "…",
    imageUrl: `/lots/${image}`,
    status: "QUEUED",
    sortKey: id,
  };
}

describe("reveal gate", () => {
  it("allows the active auction's image", async () => {
    const repo = new InMemoryRepo();
    await repo.finalizeAuction(auction("2026-07-08", "ACTIVE", "today.webp"));
    const gate = createRevealGate(repo, 0);
    expect(await gate.isRevealed("today.webp")).toBe(true);
  });

  it("allows images of finished auctions, CLOSED and VOID alike", async () => {
    const repo = new InMemoryRepo();
    await repo.finalizeAuction(auction("2026-07-06", "CLOSED", "closed.webp"));
    await repo.finalizeAuction(auction("2026-07-07", "VOID", "void.webp"));
    const gate = createRevealGate(repo, 0);
    expect(await gate.isRevealed("closed.webp")).toBe(true);
    expect(await gate.isRevealed("void.webp")).toBe(true);
  });

  it("blocks a queued lot's image and unknown files", async () => {
    const repo = new InMemoryRepo();
    await repo.finalizeAuction(auction("2026-07-08", "ACTIVE", "today.webp"));
    await repo.putItem(queuedItem("tomorrow", "tomorrow.webp"));
    const gate = createRevealGate(repo, 0);
    expect(await gate.isRevealed("tomorrow.webp")).toBe(false);
    expect(await gate.isRevealed("nope.webp")).toBe(false);
  });

  it("reveals a lot's image once its auction goes live, without a restart", async () => {
    const repo = new InMemoryRepo();
    const gate = createRevealGate(repo, 0);
    expect(await gate.isRevealed("tomorrow.webp")).toBe(false);

    await repo.finalizeAuction(auction("2026-07-09", "ACTIVE", "tomorrow.webp"));
    expect(await gate.isRevealed("tomorrow.webp")).toBe(true);
  });

  it("keeps serving an image after its auction closes (revealed set only grows)", async () => {
    const repo = new InMemoryRepo();
    await repo.finalizeAuction(auction("2026-07-08", "ACTIVE", "today.webp"));
    const gate = createRevealGate(repo, 0);
    expect(await gate.isRevealed("today.webp")).toBe(true);

    await repo.tryCloseAuction("2026-07-08");
    expect(await gate.isRevealed("today.webp")).toBe(true);
  });

  it("throttles repo re-reads on repeated misses", async () => {
    const repo = new InMemoryRepo();
    let reads = 0;
    const orig = repo.getActiveAuction.bind(repo);
    repo.getActiveAuction = async () => {
      reads++;
      return orig();
    };
    const gate = createRevealGate(repo, 60_000);
    await gate.isRevealed("guess1.webp");
    await gate.isRevealed("guess2.webp");
    await gate.isRevealed("guess3.webp");
    expect(reads).toBe(1);
  });

  it("walks the whole done-auction history, not just the first page", async () => {
    const repo = new InMemoryRepo();
    for (let i = 1; i <= 150; i++) {
      // memoryRepo keys/sorts auctions by the date string, so any unique value works
      await repo.finalizeAuction(
        auction(`2026-${String(i).padStart(3, "0")}`, "CLOSED", `lot${i}.webp`),
      );
    }
    const gate = createRevealGate(repo, 0);
    expect(await gate.isRevealed("lot150.webp")).toBe(true);
    expect(await gate.isRevealed("lot1.webp")).toBe(true);
  });
});
