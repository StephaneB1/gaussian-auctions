import { Router } from "express";
import { z } from "zod";
import type { MeResponse } from "@nga/shared";
import { repo } from "../db/index.js";
import { requireAuth } from "../auth/middleware.js";
import { setSessionCookie } from "../auth/session.js";
import { isCleanName } from "../util/profanity.js";
import { h } from "./helpers.js";

export const meRouter = Router();

function toMe(user: Awaited<ReturnType<typeof repo.getUser>>): MeResponse {
  if (!user) return { user: null };
  return {
    user: {
      id: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      totalPoints: user.totalPoints,
      auctionsPlayed: user.auctionsPlayed,
      wins: user.wins,
      monthlyPoints: user.monthlyPoints,
    },
  };
}

// GET /api/me
meRouter.get(
  "/",
  h(async (req, res) => {
    if (!req.user) {
      res.json({ user: null } satisfies MeResponse);
      return;
    }
    const user = await repo.getUser(req.user.id);
    res.json(toMe(user));
  }),
);

const nameSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "name must be at least 2 characters")
    .max(20, "name must be at most 20 characters"),
});

// POST /api/me — change display name (2–20 chars, profanity-filtered).
meRouter.post(
  "/",
  requireAuth,
  h(async (req, res) => {
    const parsed = nameSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "invalid name" });
      return;
    }
    const displayName = parsed.data.displayName;
    if (!isCleanName(displayName)) {
      res.status(400).json({ error: "please choose a different name" });
      return;
    }

    const user = await repo.getUser(req.user!.id);
    if (!user) {
      res.status(404).json({ error: "user not found" });
      return;
    }
    user.displayName = displayName;
    await repo.putUser(user);
    setSessionCookie(res, { uid: user.id, name: user.displayName, avatar: user.avatarUrl });
    res.json(toMe(user));
  }),
);
