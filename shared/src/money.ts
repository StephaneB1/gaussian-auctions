import { z } from "zod";
import { BID } from "./config.js";

const factor = 10 ** BID.DECIMALS;

/** True when `v` has at most BID.DECIMALS decimal places (float-tolerant). */
export function hasValidPrecision(v: number): boolean {
  return Math.abs(v * factor - Math.round(v * factor)) < 1e-6;
}

/** Round a bid to the allowed number of decimals. */
export function roundBid(v: number): number {
  return Math.round(v * factor) / factor;
}

/**
 * Zod schema for a bid amount. Reused by the API layer and safe to reuse on the
 * client for inline validation.
 */
export const bidAmountSchema = z
  .number({ error: "Bid must be a number" })
  .finite("Bid must be a finite number")
  .min(BID.MIN, `Bid must be at least ${BID.MIN}`)
  .max(BID.MAX, `Bid must be at most ${BID.MAX}`)
  .refine(hasValidPrecision, `Bid can have at most ${BID.DECIMALS} decimal places`);

export const bidRequestSchema = z.object({
  amount: bidAmountSchema,
});
