import { OAuth2Client } from "google-auth-library";
import { config } from "../config.js";

const client = new OAuth2Client();

export interface GoogleIdentity {
  userId: string; // internal id, "g:<sub>"
  displayName: string;
  avatarUrl?: string;
}

/**
 * Verify a Google ID token and return the identity. Throws on any failure
 * (bad signature, wrong audience, expired). Requires GOOGLE_CLIENT_ID to be set.
 */
export async function verifyGoogleIdToken(idToken: string): Promise<GoogleIdentity> {
  if (!config.googleClientId) {
    throw new Error("GOOGLE_CLIENT_ID is not configured");
  }
  const ticket = await client.verifyIdToken({
    idToken,
    audience: config.googleClientId,
  });
  const payload = ticket.getPayload();
  if (!payload?.sub) throw new Error("Invalid Google token payload");

  const name = payload.name || payload.email?.split("@")[0] || "Bidder";
  return {
    userId: `g:${payload.sub}`,
    displayName: name.slice(0, 20),
    avatarUrl: payload.picture,
  };
}
