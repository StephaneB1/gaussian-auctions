import type { Auction, Bid, Item, LeaderboardEntry, UserProfile } from "@nga/shared";
import type { BidWrite, HistoryPage, Repo } from "./repo.js";

/**
 * In-memory Repo for unit tests. Mirrors the semantics that matter for the
 * rollover idempotency guarantees: tryCloseAuction is an atomic compare-and-set
 * and activateAuction refuses to overwrite an existing auction date.
 */
export class InMemoryRepo implements Repo {
  auctions = new Map<string, Auction>();
  bids = new Map<string, Bid[]>(); // date -> bids
  items = new Map<string, Item>();
  users = new Map<string, UserProfile>();
  leaderboards = new Map<string, LeaderboardEntry[]>();
  lotSeq = 0;

  async getActiveAuction(): Promise<Auction | null> {
    for (const a of this.auctions.values()) if (a.status === "ACTIVE") return { ...a };
    return null;
  }
  async getAuction(date: string): Promise<Auction | null> {
    const a = this.auctions.get(date);
    return a ? { ...a } : null;
  }
  async listDoneAuctions(limit: number, cursor?: string | null): Promise<HistoryPage> {
    const done = [...this.auctions.values()]
      .filter((a) => a.status === "CLOSED" || a.status === "VOID")
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    const start = cursor ? Number(cursor) : 0;
    const page = done.slice(start, start + limit);
    const next = start + limit < done.length ? String(start + limit) : null;
    return { items: page.map((a) => ({ ...a })), cursor: next };
  }
  async adjacentDoneDates(date: string): Promise<{ prev: string | null; next: string | null }> {
    const dates = [...this.auctions.values()]
      .filter((a) => a.status === "CLOSED" || a.status === "VOID")
      .map((a) => a.date)
      .sort();
    const newer = dates.filter((d) => d > date);
    const older = dates.filter((d) => d < date);
    return { prev: older.at(-1) ?? null, next: newer[0] ?? null };
  }
  async tryCloseAuction(date: string): Promise<boolean> {
    const a = this.auctions.get(date);
    if (!a || a.status !== "ACTIVE") return false; // atomic compare-and-set
    a.status = "CLOSED";
    return true;
  }
  async finalizeAuction(auction: Auction): Promise<void> {
    this.auctions.set(auction.date, { ...auction });
  }
  async activateAuction(auction: Auction, itemId: string): Promise<boolean> {
    if (this.auctions.has(auction.date)) return false; // attribute_not_exists guard
    this.auctions.set(auction.date, { ...auction });
    const item = this.items.get(itemId);
    if (item) item.status = "USED";
    return true;
  }

  async getBids(date: string): Promise<Bid[]> {
    return (this.bids.get(date) ?? []).map((b) => ({ ...b }));
  }
  async getBid(date: string, userId: string): Promise<Bid | null> {
    const b = (this.bids.get(date) ?? []).find((x) => x.userId === userId);
    return b ? { ...b } : null;
  }
  async countBids(date: string): Promise<number> {
    return (this.bids.get(date) ?? []).length;
  }
  async putBid(b: BidWrite): Promise<void> {
    const list = this.bids.get(b.date) ?? [];
    const existing = list.find((x) => x.userId === b.userId);
    if (existing) {
      existing.amount = b.amount;
      existing.updatedAt = b.now;
      existing.displayName = b.displayName;
      existing.avatarUrl = b.avatarUrl;
      existing.isGuest = b.isGuest;
      existing.ipHash = b.ipHash;
    } else {
      list.push({
        userId: b.userId,
        displayName: b.displayName,
        avatarUrl: b.avatarUrl,
        amount: b.amount,
        createdAt: b.now,
        updatedAt: b.now,
        isGuest: b.isGuest,
        ipHash: b.ipHash,
      });
    }
    this.bids.set(b.date, list);
  }

  async getNextQueuedItem(): Promise<Item | null> {
    const queued = [...this.items.values()]
      .filter((i) => i.status === "QUEUED")
      .sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1));
    return queued[0] ? { ...queued[0] } : null;
  }
  async countQueuedItems(): Promise<number> {
    return [...this.items.values()].filter((i) => i.status === "QUEUED").length;
  }
  async listQueuedItems(): Promise<Item[]> {
    return [...this.items.values()]
      .filter((i) => i.status === "QUEUED")
      .sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1))
      .map((i) => ({ ...i }));
  }
  async getItem(id: string): Promise<Item | null> {
    const i = this.items.get(id);
    return i ? { ...i } : null;
  }
  async putItem(item: Item): Promise<void> {
    this.items.set(item.id, { ...item });
  }
  async deleteItem(id: string): Promise<void> {
    this.items.delete(id);
  }

  async nextLotNumber(): Promise<number> {
    this.lotSeq += 1;
    return this.lotSeq;
  }
  async setLotSeq(value: number): Promise<void> {
    this.lotSeq = value;
  }

  async getUser(id: string): Promise<UserProfile | null> {
    const u = this.users.get(id);
    return u ? structuredClone(u) : null;
  }
  async getUsers(ids: string[]): Promise<Map<string, UserProfile>> {
    const map = new Map<string, UserProfile>();
    for (const id of new Set(ids)) {
      const u = this.users.get(id);
      if (u) map.set(id, structuredClone(u));
    }
    return map;
  }
  async putUser(user: UserProfile): Promise<void> {
    this.users.set(user.id, structuredClone(user));
  }
  async deleteUser(id: string): Promise<void> {
    this.users.delete(id);
  }
  async scanUsers(): Promise<UserProfile[]> {
    return [...this.users.values()].map((u) => structuredClone(u));
  }

  async getLeaderboard(period: string): Promise<LeaderboardEntry[] | null> {
    return this.leaderboards.get(period) ?? null;
  }
  async putLeaderboard(period: string, entries: LeaderboardEntry[]): Promise<void> {
    this.leaderboards.set(period, entries);
  }
}
