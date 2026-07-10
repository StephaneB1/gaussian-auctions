import {
  BatchGetCommand,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import type { Auction, Bid, Item, LeaderboardEntry, UserProfile } from "@nga/shared";
import { ddb, TABLE } from "./client.js";
import { GSI1_ACTIVE_AUCTION, GSI1_QUEUED_ITEM, key } from "./keys.js";
import type { BidWrite, HistoryPage, Repo } from "./repo.js";

const GSI1_DONE_AUCTION = "AUCTION_DONE";

type Rec = Record<string, unknown>;

// ── record <-> domain mappers ─────────────────────────────────────────────────

function auctionToRecord(a: Auction): Rec {
  const rec: Rec = {
    ...key.auction(a.date),
    type: "AUCTION",
    date: a.date,
    lotNumber: a.lotNumber,
    status: a.status,
    item: a.item,
    opensAt: a.opensAt,
    closesAt: a.closesAt,
    participantCount: a.participantCount,
    eligibleCount: a.eligibleCount,
    stats: a.stats,
    histogram: a.histogram,
    top10: a.top10,
  };
  if (a.status === "ACTIVE") {
    rec.gsi1pk = GSI1_ACTIVE_AUCTION;
    rec.gsi1sk = a.date;
  } else if (a.status === "CLOSED" || a.status === "VOID") {
    rec.gsi1pk = GSI1_DONE_AUCTION;
    rec.gsi1sk = a.date;
  }
  return rec;
}

function recordToAuction(r: Rec): Auction {
  return {
    date: r.date as string,
    lotNumber: r.lotNumber as number,
    status: r.status as Auction["status"],
    item: r.item as Auction["item"],
    opensAt: r.opensAt as string,
    closesAt: r.closesAt as string,
    participantCount: (r.participantCount as number) ?? 0,
    eligibleCount: (r.eligibleCount as number) ?? 0,
    stats: r.stats as Auction["stats"],
    histogram: r.histogram as Auction["histogram"],
    top10: r.top10 as Auction["top10"],
  };
}

function recordToBid(r: Rec): Bid {
  return {
    userId: r.userId as string,
    displayName: r.displayName as string,
    avatarUrl: r.avatarUrl as string | undefined,
    amount: r.amount as number,
    createdAt: r.createdAt as string,
    updatedAt: r.updatedAt as string,
    isGuest: Boolean(r.isGuest),
    ipHash: r.ipHash as string | undefined,
  };
}

function itemToRecord(i: Item): Rec {
  const rec: Rec = {
    ...key.item(i.id),
    type: "ITEM",
    id: i.id,
    title: i.title,
    description: i.description,
    emoji: i.emoji,
    imageUrl: i.imageUrl,
    status: i.status,
    sortKey: i.sortKey,
  };
  if (i.status === "QUEUED") {
    rec.gsi1pk = GSI1_QUEUED_ITEM;
    rec.gsi1sk = i.sortKey;
  }
  return rec;
}

function recordToItem(r: Rec): Item {
  return {
    id: r.id as string,
    title: r.title as string,
    description: r.description as string,
    emoji: r.emoji as string,
    imageUrl: r.imageUrl as string | undefined,
    status: r.status as Item["status"],
    sortKey: r.sortKey as string,
  };
}

function userToRecord(u: UserProfile): Rec {
  return { ...key.user(u.id), type: "USER", ...u };
}

function recordToUser(r: Rec): UserProfile {
  return {
    id: r.id as string,
    displayName: r.displayName as string,
    avatarUrl: r.avatarUrl as string | undefined,
    totalPoints: (r.totalPoints as number) ?? 0,
    monthlyPoints: (r.monthlyPoints as Record<string, number>) ?? {},
    auctionsPlayed: (r.auctionsPlayed as number) ?? 0,
    wins: (r.wins as number) ?? 0,
    createdAt: r.createdAt as string,
  };
}

// ── repo ──────────────────────────────────────────────────────────────────────

export class DynamoRepo implements Repo {
  async getActiveAuction(): Promise<Auction | null> {
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLE,
        IndexName: "gsi1",
        KeyConditionExpression: "gsi1pk = :pk",
        ExpressionAttributeValues: { ":pk": GSI1_ACTIVE_AUCTION },
        Limit: 1,
      }),
    );
    const item = res.Items?.[0];
    return item ? recordToAuction(item) : null;
  }

  async getAuction(date: string): Promise<Auction | null> {
    const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: key.auction(date) }));
    return res.Item ? recordToAuction(res.Item) : null;
  }

  async listDoneAuctions(limit: number, cursor?: string | null): Promise<HistoryPage> {
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLE,
        IndexName: "gsi1",
        KeyConditionExpression: "gsi1pk = :pk",
        ExpressionAttributeValues: { ":pk": GSI1_DONE_AUCTION },
        ScanIndexForward: false, // reverse chronological
        Limit: limit,
        ExclusiveStartKey: cursor ? decodeCursor(cursor) : undefined,
      }),
    );
    return {
      items: (res.Items ?? []).map(recordToAuction),
      cursor: res.LastEvaluatedKey ? encodeCursor(res.LastEvaluatedKey) : null,
    };
  }

  async adjacentDoneDates(date: string): Promise<{ prev: string | null; next: string | null }> {
    const side = async (op: ">" | "<", forward: boolean): Promise<string | null> => {
      const res = await ddb.send(
        new QueryCommand({
          TableName: TABLE,
          IndexName: "gsi1",
          KeyConditionExpression: `gsi1pk = :pk AND gsi1sk ${op} :d`,
          ExpressionAttributeValues: { ":pk": GSI1_DONE_AUCTION, ":d": date },
          ScanIndexForward: forward,
          Limit: 1,
        }),
      );
      return (res.Items?.[0]?.date as string | undefined) ?? null;
    };
    const [next, prev] = await Promise.all([side(">", true), side("<", false)]);
    return { prev, next };
  }

  async tryCloseAuction(date: string): Promise<boolean> {
    try {
      await ddb.send(
        new UpdateCommand({
          TableName: TABLE,
          Key: key.auction(date),
          UpdateExpression: "SET #s = :closed",
          ConditionExpression: "#s = :active",
          ExpressionAttributeNames: { "#s": "status" },
          ExpressionAttributeValues: { ":closed": "CLOSED", ":active": "ACTIVE" },
        }),
      );
      return true;
    } catch (err) {
      if ((err as { name?: string }).name === "ConditionalCheckFailedException") return false;
      throw err;
    }
  }

  async finalizeAuction(auction: Auction): Promise<void> {
    await ddb.send(new PutCommand({ TableName: TABLE, Item: auctionToRecord(auction) }));
  }

  async activateAuction(auction: Auction, itemId: string): Promise<boolean> {
    try {
      await ddb.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Put: {
                TableName: TABLE,
                Item: auctionToRecord(auction),
                ConditionExpression: "attribute_not_exists(PK)",
              },
            },
            {
              Update: {
                TableName: TABLE,
                Key: key.item(itemId),
                UpdateExpression: "SET #s = :used REMOVE gsi1pk, gsi1sk",
                ExpressionAttributeNames: { "#s": "status" },
                ExpressionAttributeValues: { ":used": "USED" },
              },
            },
          ],
        }),
      );
      return true;
    } catch (err) {
      if (err instanceof TransactionCanceledException) return false;
      throw err;
    }
  }

  async getBids(date: string): Promise<Bid[]> {
    const bids: Bid[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const res = await ddb.send(
        new QueryCommand({
          TableName: TABLE,
          KeyConditionExpression: "PK = :pk AND begins_with(SK, :bid)",
          ExpressionAttributeValues: { ":pk": `AUCTION#${date}`, ":bid": "BID#" },
          ExclusiveStartKey: start,
        }),
      );
      for (const r of res.Items ?? []) bids.push(recordToBid(r));
      start = res.LastEvaluatedKey;
    } while (start);
    return bids;
  }

  async getBid(date: string, userId: string): Promise<Bid | null> {
    const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: key.bid(date, userId) }));
    return res.Item ? recordToBid(res.Item) : null;
  }

  async countBids(date: string): Promise<number> {
    let count = 0;
    let start: Record<string, unknown> | undefined;
    do {
      const res = await ddb.send(
        new QueryCommand({
          TableName: TABLE,
          Select: "COUNT",
          KeyConditionExpression: "PK = :pk AND begins_with(SK, :bid)",
          ExpressionAttributeValues: { ":pk": `AUCTION#${date}`, ":bid": "BID#" },
          ExclusiveStartKey: start,
        }),
      );
      count += res.Count ?? 0;
      start = res.LastEvaluatedKey;
    } while (start);
    return count;
  }

  async putBid(b: BidWrite): Promise<void> {
    const names: Record<string, string> = { "#g": "isGuest" };
    const values: Record<string, unknown> = {
      ":amount": b.amount,
      ":now": b.now,
      ":g": b.isGuest,
      ":dn": b.displayName,
      ":uid": b.userId,
      ":type": "BID",
    };
    const sets = [
      "#type = :type",
      "userId = :uid",
      "displayName = :dn",
      "amount = :amount",
      "#g = :g",
      "updatedAt = :now",
      "createdAt = if_not_exists(createdAt, :now)",
    ];
    names["#type"] = "type";
    if (b.avatarUrl !== undefined) {
      sets.push("avatarUrl = :av");
      values[":av"] = b.avatarUrl;
    }
    if (b.ipHash !== undefined) {
      sets.push("ipHash = :ip");
      values[":ip"] = b.ipHash;
    }
    await ddb.send(
      new UpdateCommand({
        TableName: TABLE,
        Key: key.bid(b.date, b.userId),
        UpdateExpression: "SET " + sets.join(", "),
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      }),
    );
  }

  async getNextQueuedItem(): Promise<Item | null> {
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLE,
        IndexName: "gsi1",
        KeyConditionExpression: "gsi1pk = :pk",
        ExpressionAttributeValues: { ":pk": GSI1_QUEUED_ITEM },
        ScanIndexForward: true,
        Limit: 1,
      }),
    );
    const item = res.Items?.[0];
    return item ? recordToItem(item) : null;
  }

  async countQueuedItems(): Promise<number> {
    const res = await ddb.send(
      new QueryCommand({
        TableName: TABLE,
        IndexName: "gsi1",
        Select: "COUNT",
        KeyConditionExpression: "gsi1pk = :pk",
        ExpressionAttributeValues: { ":pk": GSI1_QUEUED_ITEM },
      }),
    );
    return res.Count ?? 0;
  }

  async listQueuedItems(): Promise<Item[]> {
    const items: Item[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const res = await ddb.send(
        new QueryCommand({
          TableName: TABLE,
          IndexName: "gsi1",
          KeyConditionExpression: "gsi1pk = :pk",
          ExpressionAttributeValues: { ":pk": GSI1_QUEUED_ITEM },
          ScanIndexForward: true,
          ExclusiveStartKey: start,
        }),
      );
      for (const r of res.Items ?? []) items.push(recordToItem(r));
      start = res.LastEvaluatedKey;
    } while (start);
    return items;
  }

  async getItem(id: string): Promise<Item | null> {
    const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: key.item(id) }));
    return res.Item ? recordToItem(res.Item) : null;
  }

  async putItem(item: Item): Promise<void> {
    await ddb.send(new PutCommand({ TableName: TABLE, Item: itemToRecord(item) }));
  }

  async deleteItem(id: string): Promise<void> {
    await ddb.send(new DeleteCommand({ TableName: TABLE, Key: key.item(id) }));
  }

  async nextLotNumber(): Promise<number> {
    const res = await ddb.send(
      new UpdateCommand({
        TableName: TABLE,
        Key: key.lotSeq(),
        UpdateExpression: "SET #v = if_not_exists(#v, :zero) + :one",
        ExpressionAttributeNames: { "#v": "value" },
        ExpressionAttributeValues: { ":zero": 0, ":one": 1 },
        ReturnValues: "UPDATED_NEW",
      }),
    );
    return (res.Attributes?.value as number) ?? 1;
  }

  async setLotSeq(value: number): Promise<void> {
    await ddb.send(
      new PutCommand({ TableName: TABLE, Item: { ...key.lotSeq(), type: "SEQ", value } }),
    );
  }

  async getUser(id: string): Promise<UserProfile | null> {
    const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: key.user(id) }));
    return res.Item ? recordToUser(res.Item) : null;
  }

  async getUsers(ids: string[]): Promise<Map<string, UserProfile>> {
    const map = new Map<string, UserProfile>();
    const unique = [...new Set(ids)];
    for (let i = 0; i < unique.length; i += 100) {
      const batch = unique.slice(i, i + 100);
      const res = await ddb.send(
        new BatchGetCommand({
          RequestItems: { [TABLE]: { Keys: batch.map((id) => key.user(id)) } },
        }),
      );
      for (const r of res.Responses?.[TABLE] ?? []) {
        const u = recordToUser(r);
        map.set(u.id, u);
      }
    }
    return map;
  }

  async putUser(user: UserProfile): Promise<void> {
    await ddb.send(new PutCommand({ TableName: TABLE, Item: userToRecord(user) }));
  }

  async deleteUser(id: string): Promise<void> {
    await ddb.send(new DeleteCommand({ TableName: TABLE, Key: key.user(id) }));
  }

  async scanUsers(): Promise<UserProfile[]> {
    const users: UserProfile[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const res = await ddb.send(
        new ScanCommand({
          TableName: TABLE,
          FilterExpression: "#t = :u",
          ExpressionAttributeNames: { "#t": "type" },
          ExpressionAttributeValues: { ":u": "USER" },
          ExclusiveStartKey: start,
        }),
      );
      for (const r of res.Items ?? []) users.push(recordToUser(r));
      start = res.LastEvaluatedKey;
    } while (start);
    return users;
  }

  async getLeaderboard(period: string): Promise<LeaderboardEntry[] | null> {
    const res = await ddb.send(new GetCommand({ TableName: TABLE, Key: key.leaderboard(period) }));
    return res.Item ? (res.Item.entries as LeaderboardEntry[]) : null;
  }

  async putLeaderboard(period: string, entries: LeaderboardEntry[]): Promise<void> {
    await ddb.send(
      new PutCommand({
        TableName: TABLE,
        Item: {
          ...key.leaderboard(period),
          type: "LB",
          period,
          entries,
          updatedAt: new Date().toISOString(),
        },
      }),
    );
  }
}

function encodeCursor(k: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(k)).toString("base64url");
}
function decodeCursor(c: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(c, "base64url").toString("utf8"));
}
