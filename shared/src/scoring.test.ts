import { describe, expect, it } from "vitest";
import {
  accuracy,
  accuracyPoints,
  crowdStats,
  logHistogram,
  median,
  rankBonus,
  scoreAuction,
} from "./scoring.js";
import type { Bid } from "./types.js";

function bid(userId: string, amount: number, createdAt: string, isGuest = false): Bid {
  return {
    userId,
    displayName: userId,
    amount,
    createdAt,
    updatedAt: createdAt,
    isGuest,
  };
}

describe("median", () => {
  it("odd count returns the middle", () => {
    expect(median([3, 1, 2])).toBe(2);
  });
  it("even count averages the two middles", () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
  it("single value", () => {
    expect(median([42])).toBe(42);
  });
  it("throws on empty", () => {
    expect(() => median([])).toThrow();
  });
});

describe("crowdStats", () => {
  it("computes median/mean/min/max/count; median != mean shows the gag", () => {
    // 1,1,1,1,1000 -> median 1, mean ~200.8
    const s = crowdStats([1, 1, 1, 1, 1000]);
    expect(s.crowdPrice).toBe(1);
    expect(s.mean).toBeCloseTo(200.8, 5);
    expect(s.min).toBe(1);
    expect(s.max).toBe(1000);
    expect(s.count).toBe(5);
  });
});

describe("accuracy & points", () => {
  it("exact bid scores 100", () => {
    expect(accuracy(50, 50)).toBe(0);
    expect(accuracyPoints(50, 50)).toBe(100);
  });
  it("10x off scores 0", () => {
    expect(accuracy(500, 50)).toBeCloseTo(1, 10);
    expect(accuracyPoints(500, 50)).toBe(0);
    expect(accuracyPoints(5, 50)).toBe(0);
  });
  it("more than 10x off is clamped at 0, never negative", () => {
    expect(accuracyPoints(50000, 50)).toBe(0);
  });
  it("2x off is symmetric up and down", () => {
    expect(accuracyPoints(100, 50)).toBe(accuracyPoints(25, 50));
    expect(accuracyPoints(100, 50)).toBe(70); // round(100*(1-0.30103))
  });
  it("non-positive bids score 0", () => {
    expect(accuracyPoints(0, 50)).toBe(0);
  });
});

describe("rankBonus", () => {
  it("podium bonuses then zero", () => {
    expect(rankBonus(1)).toBe(50);
    expect(rankBonus(2)).toBe(25);
    expect(rankBonus(3)).toBe(10);
    expect(rankBonus(4)).toBe(0);
    expect(rankBonus(999)).toBe(0);
  });
});

describe("logHistogram", () => {
  it("buckets across a log range and preserves total count", () => {
    const amounts = [1, 5, 10, 50, 100, 500, 1000];
    const h = logHistogram(amounts, 6);
    expect(h.length).toBe(6);
    expect(h.reduce((a, b) => a + b.count, 0)).toBe(amounts.length);
  });
  it("all-equal amounts collapse to a single bucket", () => {
    const h = logHistogram([7, 7, 7]);
    expect(h.length).toBe(1);
    expect(h[0]!.count).toBe(3);
  });
  it("empty input yields no buckets", () => {
    expect(logHistogram([])).toEqual([]);
  });
  it("max value lands in the last bucket", () => {
    const h = logHistogram([1, 10, 100], 4);
    expect(h[h.length - 1]!.count).toBeGreaterThanOrEqual(1);
  });
});

describe("scoreAuction", () => {
  it("ranks by points, breaks ties by earlier createdAt", () => {
    // crowd median of [10,10,100] = 10. Two exact bids (100 pts) tie.
    const bids = [
      bid("late", 10, "2026-07-01T10:00:00.000Z"),
      bid("early", 10, "2026-07-01T09:00:00.000Z"),
      bid("far", 100, "2026-07-01T08:00:00.000Z"),
    ];
    const res = scoreAuction(bids)!;
    expect(res.stats.crowdPrice).toBe(10);
    expect(res.scored[0]!.userId).toBe("early"); // earlier wins the tie
    expect(res.scored[1]!.userId).toBe("late");
    expect(res.scored[0]!.rank).toBe(1);
    expect(res.scored[0]!.rankBonus).toBe(50);
    // base 100 + rank 50 + participation 1
    expect(res.scored[0]!.totalPoints).toBe(151);
  });

  it("everyone gets the +1 participation point", () => {
    const res = scoreAuction([
      bid("a", 1000, "2026-07-01T09:00:00.000Z"),
      bid("b", 5, "2026-07-01T09:00:00.000Z"),
    ])!;
    // both far off -> base 0, only rank1 gets +50
    const b = res.scored.find((s) => s.userId === "b" && s.rank > 3);
    for (const s of res.scored) {
      expect(s.totalPoints).toBeGreaterThanOrEqual(1);
    }
    void b;
  });

  it("returns null when there are no eligible bids (VOID)", () => {
    expect(scoreAuction([])).toBeNull();
  });

  it("builds a top10 capped at 10 entries", () => {
    const bids = Array.from({ length: 15 }, (_, i) =>
      bid(`u${i}`, 10 + i, `2026-07-01T09:00:${String(i).padStart(2, "0")}.000Z`),
    );
    const res = scoreAuction(bids)!;
    expect(res.top10.length).toBe(10);
    expect(res.top10[0]!.rank).toBe(1);
  });
});

describe("guest exclusion", () => {
  it("guests are excluded before scoring, changing the crowd price", () => {
    // Caller filters to eligible (signed-in) bids. Prove the guest would move
    // the median if wrongly included.
    const all = [
      bid("a", 10, "2026-07-01T09:00:00.000Z"),
      bid("b", 20, "2026-07-01T09:00:01.000Z"),
      bid("guest", 1_000_000, "2026-07-01T09:00:02.000Z", true),
    ];
    const eligible = all.filter((b) => !b.isGuest);
    const res = scoreAuction(eligible)!;
    expect(res.stats.crowdPrice).toBe(15); // median(10,20), guest ignored
    expect(res.scored.some((s) => s.userId === "guest")).toBe(false);
    expect(res.top10.some((s) => s.userId === "guest")).toBe(false);
    // With the guest wrongly included the median would jump to 20.
    expect(scoreAuction(all)!.stats.crowdPrice).toBe(20);
  });
});
