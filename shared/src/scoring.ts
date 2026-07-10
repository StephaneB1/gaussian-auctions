import { HISTOGRAM_BUCKETS, SCORING } from "./config.js";
import type { Bid, CrowdStats, HistogramBucket, Top10Entry } from "./types.js";

/** Median of a non-empty list. Average of the two middles for even counts. */
export function median(values: number[]): number {
  if (values.length === 0) throw new Error("median of empty list");
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Crowd statistics over the given amounts. Callers pass ONLY eligible
 * (signed-in) bid amounts — guests are excluded before this point.
 */
export function crowdStats(amounts: number[]): CrowdStats {
  if (amounts.length === 0) throw new Error("crowdStats of empty list");
  const sum = amounts.reduce((a, b) => a + b, 0);
  return {
    crowdPrice: median(amounts),
    mean: sum / amounts.length,
    min: Math.min(...amounts),
    max: Math.max(...amounts),
    count: amounts.length,
  };
}

/** accuracy = |log10(bid / crowdPrice)|. 0 = exact, 1 = 10x off. */
export function accuracy(bid: number, crowdPrice: number): number {
  if (bid <= 0 || crowdPrice <= 0) return Infinity;
  return Math.abs(Math.log10(bid / crowdPrice));
}

/** Base accuracy points: max(0, round(100 * (1 - accuracy))). */
export function accuracyPoints(bid: number, crowdPrice: number): number {
  const acc = accuracy(bid, crowdPrice);
  if (!Number.isFinite(acc)) return 0;
  return Math.max(0, Math.round(SCORING.MAX_ACCURACY_POINTS * (1 - acc)));
}

/** Rank bonus for a 1-indexed rank (0 for anything past the podium). */
export function rankBonus(rank: number): number {
  return SCORING.RANK_BONUS[rank - 1] ?? 0;
}

export interface ScoredBid {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  amount: number;
  createdAt: string;
  accuracy: number;
  basePoints: number;
  rank: number;
  rankBonus: number;
  /** basePoints + rankBonus + participation. */
  totalPoints: number;
}

export interface AuctionScore {
  stats: CrowdStats;
  histogram: HistogramBucket[];
  scored: ScoredBid[]; // ranked, best first
  top10: Top10Entry[];
}

/**
 * Score a closed auction from its ELIGIBLE bids (guests already removed).
 * Ranking is by base accuracy points desc, ties broken by earlier createdAt.
 * Returns null when there are no eligible bids (auction should become VOID).
 */
export function scoreAuction(eligibleBids: Bid[]): AuctionScore | null {
  if (eligibleBids.length === 0) return null;

  const stats = crowdStats(eligibleBids.map((b) => b.amount));
  const crowd = stats.crowdPrice;

  const ranked = eligibleBids
    .map((b) => ({
      bid: b,
      accuracy: accuracy(b.amount, crowd),
      basePoints: accuracyPoints(b.amount, crowd),
    }))
    .sort((a, b) => {
      if (b.basePoints !== a.basePoints) return b.basePoints - a.basePoints;
      // Tie-break: earlier bid wins.
      return a.bid.createdAt < b.bid.createdAt ? -1 : a.bid.createdAt > b.bid.createdAt ? 1 : 0;
    });

  const scored: ScoredBid[] = ranked.map((r, i) => {
    const rank = i + 1;
    const bonus = rankBonus(rank);
    return {
      userId: r.bid.userId,
      displayName: r.bid.displayName,
      avatarUrl: r.bid.avatarUrl,
      amount: r.bid.amount,
      createdAt: r.bid.createdAt,
      accuracy: r.accuracy,
      basePoints: r.basePoints,
      rank,
      rankBonus: bonus,
      totalPoints: r.basePoints + bonus + SCORING.PARTICIPATION_POINTS,
    };
  });

  const top10: Top10Entry[] = scored.slice(0, 10).map((s) => ({
    rank: s.rank,
    userId: s.userId,
    displayName: s.displayName,
    avatarUrl: s.avatarUrl,
    bid: s.amount,
    points: s.totalPoints,
  }));

  return {
    stats,
    histogram: logHistogram(eligibleBids.map((b) => b.amount)),
    scored,
    top10,
  };
}

/**
 * Log-scale histogram over positive amounts. Buckets are evenly spaced in
 * log10 space between the min and max amount. Amounts equal to the max land in
 * the last bucket.
 */
export function logHistogram(
  amounts: number[],
  bucketCount: number = HISTOGRAM_BUCKETS,
): HistogramBucket[] {
  const positive = amounts.filter((a) => a > 0);
  if (positive.length === 0) return [];

  const min = Math.min(...positive);
  const max = Math.max(...positive);
  const lgMin = Math.log10(min);
  const lgMax = Math.log10(max);

  // All bids identical (or a single bid): one bucket holding everything.
  if (lgMax - lgMin < 1e-12) {
    return [{ loEdge: min, hiEdge: max, count: positive.length }];
  }

  const span = lgMax - lgMin;
  const buckets: HistogramBucket[] = Array.from({ length: bucketCount }, (_, i) => ({
    loEdge: 10 ** (lgMin + (span * i) / bucketCount),
    hiEdge: 10 ** (lgMin + (span * (i + 1)) / bucketCount),
    count: 0,
  }));

  for (const v of positive) {
    let idx = Math.floor(((Math.log10(v) - lgMin) / span) * bucketCount);
    if (idx < 0) idx = 0;
    if (idx >= bucketCount) idx = bucketCount - 1;
    buckets[idx]!.count += 1;
  }

  return buckets;
}
