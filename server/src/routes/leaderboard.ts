import { Router } from "express";
import type { LeaderboardResponse } from "@nga/shared";
import { repo } from "../db/index.js";
import { h } from "./helpers.js";

export const leaderboardRouter = Router();

// GET /api/leaderboard?period=alltime|yyyy-mm
leaderboardRouter.get(
  "/",
  h(async (req, res) => {
    const raw = typeof req.query.period === "string" ? req.query.period : "alltime";
    const period = raw === "alltime" || /^\d{4}-\d{2}$/.test(raw) ? raw : "alltime";
    const entries = (await repo.getLeaderboard(period)) ?? [];
    const body: LeaderboardResponse = { period, entries };
    res.json(body);
  }),
);
