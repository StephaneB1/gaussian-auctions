import type { NextFunction, Request, RequestHandler, Response } from "express";
import {
  SCORING,
  accuracy,
  accuracyPoints,
  type Auction,
  type Bid,
  type LotResponse,
} from "@nga/shared";

// Express 5's ParamsDictionary types route params as `string | string[]` (to
// cover repeated params like `/:id+`). All our routes use scalar params, so we
// narrow to plain strings here — one cast at the wrapper boundary instead of at
// every `req.params.x` read.
type ScalarParamsRequest = Request<Record<string, string>>;

/** Wrap an async handler so thrown errors reach the Express error middleware. */
export function h(
  fn: (req: ScalarParamsRequest, res: Response) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req as ScalarParamsRequest, res).catch(next);
  };
}

/** Strip reveal-only fields from an auction that hasn't closed yet (sealed bids). */
export function publicAuction(a: Auction): Auction {
  if (a.status === "CLOSED" || a.status === "VOID") return a;
  const { stats, histogram, top10, ...rest } = a;
  void stats;
  void histogram;
  void top10;
  return rest;
}

/** The caller's own result for a closed lot. Works for guests (display-only). */
export function computeYourResult(auction: Auction, bid: Bid | null): LotResponse["yourResult"] {
  if (!bid) return null;
  const base = { amount: bid.amount, isGuest: bid.isGuest };

  if (auction.status !== "CLOSED" || !auction.stats) {
    return { ...base, accuracy: 0, points: 0, rank: null };
  }

  const crowd = auction.stats.crowdPrice;
  const acc = accuracy(bid.amount, crowd);

  if (bid.isGuest) {
    // Guests are excluded from ranking/points; show their would-be accuracy only.
    return { ...base, accuracy: acc, points: accuracyPoints(bid.amount, crowd), rank: null };
  }

  const inTop10 = auction.top10?.find((t) => t.userId === bid.userId);
  if (inTop10) {
    return { ...base, accuracy: acc, points: inTop10.points, rank: inTop10.rank };
  }
  return {
    ...base,
    accuracy: acc,
    points: accuracyPoints(bid.amount, crowd) + SCORING.PARTICIPATION_POINTS,
    rank: null,
  };
}

/** Guest pseudo-user id derived from their salted IP hash (1 bid per IP). */
export function guestUserId(ipHash: string): string {
  return `guest:${ipHash}`;
}

export function notFound(res: Response, msg = "not found"): void {
  res.status(404).json({ error: msg });
}

// re-export so route files don't each import express types for next
export type { NextFunction };
