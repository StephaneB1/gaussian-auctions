/**
 * Single source of truth for game-rule constants. Both the server (scoring at
 * rollover) and the client (previewing a guest's would-be result) import these,
 * so the numbers can never drift between the two.
 */
export const SCORING = {
  /** Score when your bid exactly equals the crowd price. */
  MAX_ACCURACY_POINTS: 100,
  /**
   * points = max(0, round(MAX * (1 - accuracy))) where
   * accuracy = |log10(bid / crowdPrice)|. So a 10x miss (accuracy = 1) scores 0.
   */
  RANK_BONUS: [50, 25, 10] as const, // 1st, 2nd, 3rd
  PARTICIPATION_POINTS: 1, // any signed-in bid
} as const;

/** Bid amount bounds (imaginary currency). */
export const BID = {
  MIN: 0.01,
  MAX: 999_999_999,
  DECIMALS: 2,
} as const;

/** Reveal-page histogram resolution. */
export const HISTOGRAM_BUCKETS = 12;

/** Auctions roll over daily at this UTC hour. */
export const ROLLOVER_UTC_HOUR = 12;

/** Denormalized leaderboard sizes. */
export const TOP_N_AUCTION = 10; // top10[] stored on each closed auction
export const TOP_N_LEADERBOARD = 100; // cached leaderboard length

/** Warn loudly when the content queue drops below this many items. */
export const QUEUE_LOW_WATERMARK = 5;
