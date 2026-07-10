export type AuctionStatus = "QUEUED" | "ACTIVE" | "CLOSED" | "VOID";
export type ItemStatus = "QUEUED" | "ACTIVE" | "USED";

/** A single bid, as scored. `createdAt`/`updatedAt` are ISO-8601 strings. */
export interface Bid {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  amount: number;
  createdAt: string;
  updatedAt: string;
  isGuest: boolean;
  /** Salted hash of the guest's IP. Never a raw IP. Absent for signed-in users. */
  ipHash?: string;
}

export interface CrowdStats {
  crowdPrice: number; // median of eligible bids
  mean: number;
  min: number;
  max: number;
  count: number;
}

export interface HistogramBucket {
  loEdge: number;
  hiEdge: number;
  count: number;
}

/** Denormalized winner row stored on a closed auction. */
export interface Top10Entry {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  bid: number;
  points: number; // base accuracy points + rank bonus + participation
}

/** The absurd item that becomes an auction. */
export interface Item {
  id: string;
  title: string;
  description: string;
  /** Lot image URL (e.g. S3/CloudFront) — the card's visual. */
  imageUrl?: string;
  /** Optional legacy emoji, shown only when a lot has no image. */
  emoji?: string;
  status: ItemStatus;
  sortKey: string; // lexicographic queue order
}

export interface Auction {
  date: string; // yyyy-mm-dd, the opening day (UTC)
  lotNumber: number;
  status: AuctionStatus;
  item: Pick<Item, "title" | "description" | "imageUrl" | "emoji">;
  opensAt: string; // ISO-8601
  closesAt: string; // ISO-8601
  participantCount: number;
  eligibleCount: number;
  // Present only once CLOSED (absent when VOID / no eligible bids):
  stats?: CrowdStats;
  histogram?: HistogramBucket[];
  top10?: Top10Entry[];
}

export interface UserProfile {
  id: string;
  displayName: string;
  avatarUrl?: string;
  totalPoints: number;
  /** yyyy-mm -> points earned that month. */
  monthlyPoints: Record<string, number>;
  auctionsPlayed: number;
  wins: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  points: number;
}

// ── API DTOs ────────────────────────────────────────────────────────────────

/** Public view of the current auction, respecting the sealed-bid rule. */
export interface CurrentAuctionResponse {
  auction: Auction;
  /** The caller's own bid, if any. Never anyone else's, never stats pre-close. */
  yourBid: { amount: number; isGuest: boolean; updatedAt: string } | null;
}

export interface LotResponse {
  auction: Auction;
  /** The caller's own result (works for guests too, computed vs crowd price). */
  yourResult: {
    amount: number;
    isGuest: boolean;
    accuracy: number;
    points: number;
    rank: number | null; // null for guests (excluded from ranking)
  } | null;
  /** Adjacent closed lots for prev/next navigation (dates, or null at the ends). */
  neighbors: { prev: string | null; next: string | null };
  /**
   * Eligible bid amounts, ascending — the raw distribution for the reveal curve.
   * Only populated once the lot is CLOSED; empty while sealed (never leaks live bids).
   */
  amounts: number[];
}

export interface HistoryItem {
  date: string;
  lotNumber: number;
  status: AuctionStatus;
  title: string;
  emoji?: string;
  imageUrl?: string;
  crowdPrice: number | null;
  winner: { displayName: string; avatarUrl?: string } | null;
}

export interface HistoryResponse {
  items: HistoryItem[];
  cursor: string | null;
}

export interface LeaderboardResponse {
  period: string; // "alltime" | "yyyy-mm"
  entries: LeaderboardEntry[];
}

export interface MeResponse {
  user: {
    id: string;
    displayName: string;
    avatarUrl?: string;
    totalPoints: number;
    auctionsPlayed: number;
    wins: number;
    /** yyyy-mm -> points earned that month, for the profile breakdown. */
    monthlyPoints: Record<string, number>;
  } | null; // null => guest / signed out
}

export interface PublicConfigResponse {
  brandName: string;
  shareTag: string;
  currencySymbol: string;
  slateUrl: string;
  googleClientId: string; // empty string => Google sign-in disabled
  /** When true, guests can't submit server bids — they guess locally instead. */
  disableGuestBid: boolean;
}
