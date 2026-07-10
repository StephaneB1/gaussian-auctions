import type { NextFunction, Request, Response } from "express";
import { clientIp } from "./ip.js";

interface Bucket {
  tokens: number;
  updated: number;
}

/**
 * In-memory token-bucket rate limiter, keyed by IP. Safe because App Runner runs
 * exactly one instance (min 1 / max 1) — no shared store needed. Buckets are
 * pruned lazily so memory stays bounded on a low-traffic game.
 */
export function rateLimit(opts: { capacity: number; refillPerSec: number }) {
  const buckets = new Map<string, Bucket>();
  let lastPrune = Date.now();

  return function (req: Request, res: Response, next: NextFunction): void {
    const now = Date.now();
    const ipKey = clientIp(req);

    let b = buckets.get(ipKey);
    if (!b) {
      b = { tokens: opts.capacity, updated: now };
      buckets.set(ipKey, b);
    } else {
      const elapsed = (now - b.updated) / 1000;
      b.tokens = Math.min(opts.capacity, b.tokens + elapsed * opts.refillPerSec);
      b.updated = now;
    }

    if (b.tokens < 1) {
      res.status(429).json({ error: "slow down — too many requests" });
      return;
    }
    b.tokens -= 1;

    // Prune idle buckets occasionally.
    if (now - lastPrune > 60_000) {
      for (const [k, v] of buckets) {
        if (now - v.updated > 10 * 60_000) buckets.delete(k);
      }
      lastPrune = now;
    }
    next();
  };
}
