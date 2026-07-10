import { Router } from "express";
import { z } from "zod";
import type { MeResponse, UserProfile } from "@nga/shared";
import { repo } from "../db/index.js";
import { verifyGoogleIdToken } from "../auth/google.js";
import { clearSessionCookie, setSessionCookie } from "../auth/session.js";
import { log } from "../log.js";
import { h } from "./helpers.js";

export const authRouter = Router();

const googleSchema = z.object({ credential: z.string().min(1) });

// POST /api/auth/google — verify ID token, upsert user, issue session cookie.
authRouter.post(
  "/google",
  h(async (req, res) => {
    const parsed = googleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "missing credential" });
      return;
    }

    let identity;
    try {
      identity = await verifyGoogleIdToken(parsed.data.credential);
    } catch (err) {
      log.warn("google verify failed", (err as Error).message);
      res.status(401).json({ error: "invalid Google token" });
      return;
    }

    let user = await repo.getUser(identity.userId);
    if (!user) {
      user = {
        id: identity.userId,
        displayName: identity.displayName,
        avatarUrl: identity.avatarUrl,
        totalPoints: 0,
        monthlyPoints: {},
        auctionsPlayed: 0,
        wins: 0,
        createdAt: new Date().toISOString(),
      } satisfies UserProfile;
      await repo.putUser(user);
    } else if (user.avatarUrl !== identity.avatarUrl) {
      user.avatarUrl = identity.avatarUrl; // keep chosen display name, refresh avatar
      await repo.putUser(user);
    }

    setSessionCookie(res, { uid: user.id, name: user.displayName, avatar: user.avatarUrl });
    const body: MeResponse = {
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
    res.json(body);
  }),
);

// POST /api/auth/logout
authRouter.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});
