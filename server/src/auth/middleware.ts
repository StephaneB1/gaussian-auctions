import type { NextFunction, Request, Response } from "express";
import { SESSION_COOKIE, verifySessionToken } from "./session.js";

export interface AuthedUser {
  id: string;
  displayName: string;
  avatarUrl?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthedUser;
    }
  }
}

/** Populate req.user from the signed session cookie (no-op for guests). */
export function attachUser(req: Request, _res: Response, next: NextFunction): void {
  const payload = verifySessionToken(req.cookies?.[SESSION_COOKIE]);
  if (payload) {
    req.user = { id: payload.uid, displayName: payload.name, avatarUrl: payload.avatar };
  }
  next();
}

/** Guard for endpoints that require a signed-in user. */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: "sign in required" });
    return;
  }
  next();
}
