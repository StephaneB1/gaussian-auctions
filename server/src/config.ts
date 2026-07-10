import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// Load .env from the repo root (dev) if present. In production (App Runner) env
// vars come from the platform and no .env file exists — that's fine.
const here = dirname(fileURLToPath(import.meta.url));
for (const p of [resolve(here, "../../.env"), resolve(process.cwd(), ".env")]) {
  if (existsSync(p)) dotenv.config({ path: p });
}

function req(name: string, devFallback?: string): string {
  const v = process.env[name];
  // A real value must be present and must not be a leftover dev default.
  if (v && v !== "" && !v.endsWith("-change-me")) return v;
  // In production, refuse to boot rather than fall back to a known-public secret.
  if (process.env.NODE_ENV === "production") {
    throw new Error(`[config] required secret ${name} is missing or still a dev default`);
  }
  // Dev: fall back if provided, otherwise surface the gap loudly.
  if (devFallback === undefined || devFallback === "") {
    console.warn(`[config] missing env ${name} (using empty)`);
    return "";
  }
  return devFallback;
}

export const config = {
  port: Number(process.env.PORT ?? 8090),
  isProd: process.env.NODE_ENV === "production",

  tableName: req("TABLE_NAME", "neptunian-gaussian-auctions"),
  awsRegion: req("AWS_REGION", "us-east-1"),
  // Set for DynamoDB Local; leave unset in production.
  dynamoEndpoint: process.env.DYNAMODB_ENDPOINT || undefined,

  // S3 bucket holding lot images (keys: lots/<file>), uploaded by hand with
  // the AWS CLI — content is never committed or baked into the image. When
  // unset (dev), images are served from the local content/lots/ directory.
  contentBucket: process.env.CONTENT_BUCKET || undefined,

  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  sessionSecret: req("SESSION_SECRET", "dev-session-secret-change-me"),
  rolloverSecret: req("ROLLOVER_SECRET", "dev-rollover-secret-change-me"),
  ipSalt: req("IP_SALT", "dev-ip-salt-change-me"),

  // Flip to "true" once the crowd is big enough / abuse appears — guests then
  // guess locally (client-side) instead of writing bids to the server.
  disableGuestBid: process.env.DISABLE_GUEST_BID === "true",

  currencySymbol: process.env.CURRENCY_SYMBOL || "$",
  brandName: process.env.BRAND_NAME || "The Neptunian Gaussian Auctions",
  shareTag: process.env.SHARE_TAG || "TNGA",
  publicUrl: (process.env.PUBLIC_URL || "http://localhost:8090").replace(/\/$/, ""),
  slateUrl: process.env.SLATE_URL || "https://slatesource.com",
} as const;

export type Config = typeof config;
