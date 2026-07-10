import { Router } from "express";
import {
  bidRequestSchema,
  roundBid,
  type CurrentAuctionResponse,
  type HistoryItem,
  type HistoryResponse,
  type LotResponse,
} from "@nga/shared";
import { repo } from "../db/index.js";
import { config } from "../config.js";
import { hashIp } from "../antiabuse/ip.js";
import { computeYourResult, guestUserId, h, notFound, publicAuction } from "./helpers.js";

export const auctionRouter = Router();

// GET /api/auction/current — sealed: only the caller's own bid + participant count.
auctionRouter.get(
  "/current",
  h(async (req, res) => {
    const auction = await repo.getActiveAuction();
    if (!auction) {
      res.status(503).json({ error: "no active auction yet" });
      return;
    }
    const participantCount = await repo.countBids(auction.date);
    const callerId = req.user?.id ?? guestUserId(hashIp(req));
    const bid = await repo.getBid(auction.date, callerId);

    const body: CurrentAuctionResponse = {
      auction: { ...publicAuction(auction), participantCount },
      yourBid: bid ? { amount: bid.amount, isGuest: bid.isGuest, updatedAt: bid.updatedAt } : null,
    };
    res.json(body);
  }),
);

// POST /api/auction/current/bid — place or edit a sealed bid (last write wins).
auctionRouter.post(
  "/current/bid",
  h(async (req, res) => {
    const parsed = bidRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid bid", details: parsed.error.flatten() });
      return;
    }
    if (!req.user && config.disableGuestBid) {
      res.status(403).json({ error: "guest bidding is closed — sign in to bid" });
      return;
    }
    const auction = await repo.getActiveAuction();
    if (!auction) {
      res.status(503).json({ error: "no active auction" });
      return;
    }
    if (new Date(auction.closesAt).getTime() <= Date.now()) {
      res.status(409).json({ error: "auction has closed" });
      return;
    }

    const amount = roundBid(parsed.data.amount);
    const now = new Date().toISOString();

    if (req.user) {
      await repo.putBid({
        date: auction.date,
        userId: req.user.id,
        displayName: req.user.displayName,
        avatarUrl: req.user.avatarUrl,
        amount,
        isGuest: false,
        now,
      });
    } else {
      // Guest: keyed by salted IP hash -> naturally 1 bid per IP, editable.
      const ipHash = hashIp(req);
      await repo.putBid({
        date: auction.date,
        userId: guestUserId(ipHash),
        displayName: "Guest",
        amount,
        isGuest: true,
        ipHash,
        now,
      });
    }

    const participantCount = await repo.countBids(auction.date);
    const body: CurrentAuctionResponse = {
      auction: { ...publicAuction(auction), participantCount },
      yourBid: { amount, isGuest: !req.user, updatedAt: now },
    };
    res.json(body);
  }),
);

// GET /api/auction/history?cursor=
auctionRouter.get(
  "/history",
  h(async (req, res) => {
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : null;
    const page = await repo.listDoneAuctions(20, cursor);
    const items: HistoryItem[] = page.items.map((a) => ({
      date: a.date,
      lotNumber: a.lotNumber,
      status: a.status,
      title: a.item.title,
      emoji: a.item.emoji,
      imageUrl: a.item.imageUrl,
      crowdPrice: a.stats?.crowdPrice ?? null,
      winner: a.top10?.[0]
        ? { displayName: a.top10[0].displayName, avatarUrl: a.top10[0].avatarUrl }
        : null,
    }));
    const body: HistoryResponse = { items, cursor: page.cursor };
    res.json(body);
  }),
);

// GET /api/auction/:date — full reveal once closed; sealed while live.
auctionRouter.get(
  "/:date",
  h(async (req, res) => {
    const date = req.params.date ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: "bad date" });
      return;
    }
    const auction = await repo.getAuction(date);
    if (!auction) {
      notFound(res, "no such lot");
      return;
    }
    const callerId = req.user?.id ?? guestUserId(hashIp(req));
    const [bid, neighbors] = await Promise.all([
      repo.getBid(date, callerId),
      repo.adjacentDoneDates(date),
    ]);
    // Reveal the raw distribution only once closed — never leak live sealed bids.
    let amounts: number[] = [];
    if (auction.status === "CLOSED") {
      const bids = await repo.getBids(date);
      amounts = bids
        .filter((b) => !b.isGuest)
        .map((b) => b.amount)
        .sort((a, b) => a - b);
    }
    const body: LotResponse = {
      auction: publicAuction(auction),
      yourResult: computeYourResult(auction, bid),
      neighbors,
      amounts,
    };
    res.json(body);
  }),
);
