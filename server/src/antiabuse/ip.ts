import { createHash } from "node:crypto";
import type { Request } from "express";
import { config } from "../config.js";

/**
 * Client IP. App Runner terminates TLS and sets X-Forwarded-For; we trust the
 * left-most entry (Express `trust proxy` is enabled). Falls back to socket IP.
 */
export function clientIp(req: Request): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    return xff.split(",")[0]!.trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

/** Salted hash of the client IP. Raw IPs are never stored or logged. */
export function hashIp(req: Request): string {
  return createHash("sha256")
    .update(config.ipSalt)
    .update(":")
    .update(clientIp(req))
    .digest("base64url")
    .slice(0, 22);
}
