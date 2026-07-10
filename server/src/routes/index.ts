import { Router } from "express";
import { rateLimit } from "../antiabuse/rateLimit.js";
import { auctionRouter } from "./auction.js";
import { authRouter } from "./auth.js";
import { configRouter } from "./config.js";
import { leaderboardRouter } from "./leaderboard.js";
import { meRouter } from "./me.js";

export const apiRouter = Router();

// Token-bucket rate limit on all POST routes (per IP). Generous for humans,
// tight enough to blunt scripted abuse. Only one instance runs, so in-memory
// state is authoritative. Instantiate ONCE so buckets persist across requests.
const postLimiter = rateLimit({ capacity: 20, refillPerSec: 0.5 });
apiRouter.use((req, res, next) => {
  if (req.method === "POST") return postLimiter(req, res, next);
  next();
});

apiRouter.use("/config", configRouter);
apiRouter.use("/auction", auctionRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/me", meRouter);
apiRouter.use("/leaderboard", leaderboardRouter);

export { internalRouter } from "./internal.js";
