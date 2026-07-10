import type { Auction, Bid, Item, LeaderboardEntry, UserProfile } from "@nga/shared";

/** Fields needed to upsert a bid (createdAt is preserved on edit). */
export interface BidWrite {
  date: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  amount: number;
  isGuest: boolean;
  ipHash?: string;
  now: string; // ISO timestamp
}

export interface HistoryPage {
  items: Auction[];
  cursor: string | null;
}

/**
 * Storage interface. Implemented by DynamoRepo (production) and InMemoryRepo
 * (unit tests). Rollover and routes depend only on this interface, so the
 * idempotency and scoring logic is testable without AWS.
 */
export interface Repo {
  // Auctions
  getActiveAuction(): Promise<Auction | null>;
  getAuction(date: string): Promise<Auction | null>;
  listDoneAuctions(limit: number, cursor?: string | null): Promise<HistoryPage>;
  /** Dates of the closest closed lots either side of `date` (for prev/next nav). */
  adjacentDoneDates(date: string): Promise<{ prev: string | null; next: string | null }>;
  /** Conditional ACTIVE -> CLOSED. Returns true iff THIS caller won the race. */
  tryCloseAuction(date: string): Promise<boolean>;
  /** Overwrite the auction record with its finalized (CLOSED/VOID) form. */
  finalizeAuction(auction: Auction): Promise<void>;
  /** Txn: create the ACTIVE auction + mark the item USED. False if it already exists. */
  activateAuction(auction: Auction, itemId: string): Promise<boolean>;

  // Bids
  getBids(date: string): Promise<Bid[]>;
  getBid(date: string, userId: string): Promise<Bid | null>;
  countBids(date: string): Promise<number>;
  putBid(bid: BidWrite): Promise<void>;

  // Content queue
  getNextQueuedItem(): Promise<Item | null>;
  countQueuedItems(): Promise<number>;
  listQueuedItems(): Promise<Item[]>;
  getItem(id: string): Promise<Item | null>;
  putItem(item: Item): Promise<void>;
  deleteItem(id: string): Promise<void>;

  // Lot sequence
  nextLotNumber(): Promise<number>;
  setLotSeq(value: number): Promise<void>;

  // Users
  getUser(id: string): Promise<UserProfile | null>;
  getUsers(ids: string[]): Promise<Map<string, UserProfile>>;
  putUser(user: UserProfile): Promise<void>;
  deleteUser(id: string): Promise<void>;
  scanUsers(): Promise<UserProfile[]>;

  // Leaderboards
  getLeaderboard(period: string): Promise<LeaderboardEntry[] | null>;
  putLeaderboard(period: string, entries: LeaderboardEntry[]): Promise<void>;
}
