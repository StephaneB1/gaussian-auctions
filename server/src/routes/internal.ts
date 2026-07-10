import { Router } from "express";
import { repo } from "../db/index.js";
import { config } from "../config.js";
import { runRollover } from "../domain/rollover.js";
import { h } from "./helpers.js";

export const internalRouter = Router();

// POST /internal/rollover — backup trigger for the daily rollover (GH cron).
internalRouter.post(
  "/rollover",
  h(async (req, res) => {
    if (req.header("x-rollover-secret") !== config.rolloverSecret || !config.rolloverSecret) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const result = await runRollover(repo);
    res.json({ ok: true, ...result });
  }),
);
