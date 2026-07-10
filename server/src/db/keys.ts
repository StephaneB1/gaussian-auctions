/** Single-table key builders. See infra/setup.md for the table + GSI shape. */

export const GSI1 = "gsi1" as const;
export const GSI1_ACTIVE_AUCTION = "AUCTION_ACTIVE" as const;
export const GSI1_QUEUED_ITEM = "ITEM_QUEUED" as const;

export const key = {
  auction: (date: string) => ({ PK: `AUCTION#${date}`, SK: "META" }),
  bid: (date: string, userId: string) => ({ PK: `AUCTION#${date}`, SK: `BID#${userId}` }),
  bidPrefix: () => "BID#",
  user: (id: string) => ({ PK: `USER#${id}`, SK: "PROFILE" }),
  item: (id: string) => ({ PK: `ITEM#${id}`, SK: "META" }),
  leaderboard: (period: string) => ({
    PK: period === "alltime" ? "LB#ALLTIME" : `LB#${period}`,
    SK: "TOP",
  }),
  lotSeq: () => ({ PK: "SEQ#LOT", SK: "META" }),
};
