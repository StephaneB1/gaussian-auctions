import { createHmac, timingSafeEqual } from "node:crypto";
import type { Response } from "express";
import { config } from "../config.js";

export const SESSION_COOKIE = "nga_session";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface SessionPayload {
  uid: string;
  name: string;
  avatar?: string;
  exp: number; // epoch ms
}

function sign(data: string): string {
  return createHmac("sha256", config.sessionSecret).update(data).digest("base64url");
}

/** token = base64url(json).signature */
export function makeSessionToken(p: Omit<SessionPayload, "exp">): string {
  const payload: SessionPayload = { ...p, exp: Date.now() + MAX_AGE_MS };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot < 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, p: Omit<SessionPayload, "exp">): void {
  res.cookie(SESSION_COOKIE, makeSessionToken(p), {
    httpOnly: true,
    secure: config.isProd,
    sameSite: "lax",
    maxAge: MAX_AGE_MS,
    path: "/",
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}
