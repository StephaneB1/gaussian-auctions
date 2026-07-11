# The Neptunian Gaussian Auctions

**Live at [neptunian-gaussian-auctions.com](https://neptunian-gaussian-auctions.com/).**

One absurd item a day goes up for "auction." You submit a **sealed bid** — what you
think it's worth. When the gavel falls at **12:00 UTC**, the **crowd price = the
median of all eligible bids** is revealed, and you score points based on how close
you were. The gap between the mean and the median is the whole joke.

Small, boring, cheap to run: one container, one Node process, DynamoDB, ~$5–8/month.

<sub>Branding is env-configurable (`BRAND_NAME`, `SHARE_TAG`, `CURRENCY_SYMBOL`).</sub>

## Game rules

- Exactly one auction is active at a time; auctions roll over daily at **12:00 UTC**.
- Bids are **sealed** — before close you see only your own bid and the participant
  count. Never other bids, never stats.
- One bid per user per auction, **editable until close** (last write wins).
- A bid is a positive amount with 2 decimals, between **0.01 and 999,999,999**, in
  an imaginary currency (`CURRENCY_SYMBOL`, default `$`).
- At close: **crowd price = median** of eligible bids. We also compute mean, min,
  max, and a log-scale histogram (the reveal shows median vs mean — the comedy).
- **Scoring** (constants in `shared/src/config.ts`):
  - `accuracy = |log10(bid / crowdPrice)|`
  - `points = max(0, round(100 × (1 − accuracy)))` — exact = 100, 10× off = 0.
  - Podium bonus **+50 / +25 / +10** for the top 3, ties broken by earlier bid time.
  - **+1** participation point for any signed-in bid.
- **Guests can bid** (fun preserved) but guest bids are **excluded** from the crowd
  price, points, and leaderboard. Guests see their own result privately, with a
  "sign in to compete" nudge. One guest bid per IP (we store a salted hash of the
  IP, never the raw IP).
- No eligible bids → the auction is marked **VOID** and the next item opens anyway.

## Architecture

```
┌─────────────── one node:22 container on AWS App Runner (min 1 / max 1) ───────────────┐
│  Express + TS  ── serves ──▶  built React SPA (Vite)                                   │
│      │  /api/*  JSON, zod-validated                                                    │
│      │  lazy rollover middleware (idempotent, guarded by a conditional write)          │
│      ▼                                                                                 │
│  DynamoDB single table + one GSI  (on-demand)                                          │
└───────────────────────────────────────────────────────────────────────────────────────┘
        ▲ push :latest to ECR (GitHub Actions) → App Runner auto-deploys
        ▲ GitHub Actions cron POSTs /internal/rollover at 12:05 UTC (backup trigger)
```

- **Monorepo**, npm workspaces: `shared/` (pure types + scoring/median/histogram —
  fully unit-tested, no I/O), `server/` (Express + DynamoDB + seed), `client/`
  (React SPA). The server serves the built client and injects per-lot OG tags for
  `/lot/:date` so shares unfurl.
- **No external scheduler on the hot path.** Rollover runs lazily on any request
  once the window has turned, on server boot, and via the cron backup ping. It's
  idempotent — a conditional `ACTIVE → CLOSED` write means only one caller ever
  scores an auction.
- **Single table**, keys:

  | Entity | PK | SK | GSI1 (`gsi1pk` / `gsi1sk`) |
  | --- | --- | --- | --- |
  | Auction | `AUCTION#<date>` | `META` | active → `AUCTION_ACTIVE`/`<date>`; done → `AUCTION_DONE`/`<date>` |
  | Bid | `AUCTION#<date>` | `BID#<userId>` | — |
  | User | `USER#<id>` | `PROFILE` | — |
  | Leaderboard | `LB#ALLTIME` / `LB#<yyyy-mm>` | `TOP` | — |
  | Item (queue) | `ITEM#<uuid>` | `META` | queued → `ITEM_QUEUED`/`<sortKey>` |

## Local development

Requires Node 22 and Docker.

```bash
npm install
docker compose up -d          # DynamoDB Local on :8000
cp .env.example .env          # tweak if you like (guest play works with no Google id)
npm run seed                  # create table + load 30 items, a sample closed lot, today's live lot
npm run dev                   # Express on :8090, Vite on :5173 (proxies /api)
```

Open **http://localhost:5173**. Every page has data on first boot.

Other scripts: `npm test` (Vitest), `npm run typecheck`, `npm run build`,
`npm run docker:up` / `docker:down`. To run the full production container locally:
`docker compose --profile app up --build` (app on :8090, talking to DynamoDB Local).

## API

All JSON, zod-validated. Session is an httpOnly signed cookie (7 days).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/auction/current` | Sealed: your bid + participant count only |
| POST | `/api/auction/current/bid` | `{ amount }` — place/edit your sealed bid |
| GET | `/api/auction/history?cursor=` | Reverse-chron closed lots |
| GET | `/api/auction/:date` | Full reveal (stats, histogram, top10) once closed |
| GET | `/api/leaderboard?period=alltime\|yyyy-mm` | Cached top 100 |
| GET / POST | `/api/me` | Profile / change display name (2–20 chars, filtered) |
| POST | `/api/auth/google` | `{ credential }` → verify → session cookie |
| POST | `/api/auth/logout` | Clear session |
| POST | `/internal/rollover` | Backup rollover trigger (header `X-Rollover-Secret`) |
| GET | `/healthz` | Liveness |
| GET | `/api/config` | Non-secret client config |

## Adding lots

Lots live in [`content/`](content/) — `content/lots.json` (the manifest) and
`content/lots/` (images). The whole directory is **gitignored**: lot content is
never committed, never in the CI checkout, and never baked into the container
image. To add a lot: drop the image in `content/lots/`, append an entry to
`lots.json` with a **stable unique `id`**, and run:

```bash
npm run sync                 # local; idempotent — only queues genuinely new lots
```

For production, content is pushed by hand from your machine:

```bash
# 1) Upload the image to the content bucket (server reads keys under lots/).
aws s3 cp content/lots/<file>.webp "s3://$CONTENT_BUCKET/lots/"

# 2) Queue the manifest entry into the production table.
TABLE_NAME=$TABLE AWS_REGION=$AWS_REGION npm run sync
```

No deploy needed in either case. Images are served at `/lots/<file>` through a
reveal gate: a file is only served once its lot is the active auction or a
finished one — queued lots 404 until their day, even if the filename is
guessed. See [`content/README.md`](content/README.md).

## Deployment

Full one-time AWS setup (ECR, DynamoDB, S3 content bucket, Lightsail container
service, IAM, custom domain, GitHub secrets) is in
[`infra/setup.md`](infra/setup.md). After that:

1. Push to `main`. CI typechecks + tests, builds the image, pushes `:latest` and
   `:<sha>` to ECR.
2. The same workflow refreshes the Lightsail deployment, which pulls the new
   `:latest`.

The image is a multi-stage `node:22-alpine` build; the server is a single esbuild
bundle, so the runtime image carries no `node_modules` and stays well under 200 MB.
It runs as a non-root user, listens on `PORT` (default 8090), and exposes `/healthz`.

### Google sign-in setup

Sign-in uses Google Identity Services — an ID-token button verified server-side by
audience. So you need only a **Client ID** (no client secret) and **Authorized
JavaScript origins** (no redirect URIs).

1. Create a **dedicated GCP project**. The OAuth consent screen is per-project and
   shared by every client in it, so a dedicated project keeps the login popup
   branded to this app rather than some other product.
2. Configure the **OAuth consent screen** (User type: External): app name, your
   support email, and the privacy / terms links the app serves at `/privacy` and
   `/terms`. **Publish** it so anyone — not just test users — can sign in.
3. Create an **OAuth client → Web application**. Authorized JavaScript origins: your
   production origin plus `http://localhost:5173` (Vite) and `http://localhost:8090`
   (local container). Leave the redirect URIs empty.
4. Put the resulting `…apps.googleusercontent.com` value in `GOOGLE_CLIENT_ID`. The
   server verifies tokens with it and serves it to the client via `/api/config`, so
   one value drives both sides. Leave it blank to run guest-only.

### Cost (~$5–8/month)

- **App Runner** 0.25 vCPU / 0.5 GB, one instance: ~$4–6/mo.
- **ECR**: pennies (a few image versions).
- **DynamoDB** on-demand at this scale: ~$0.
- Traffic: negligible.

## Environment variables

See [`.env.example`](.env.example). Required in production: `TABLE_NAME`,
`AWS_REGION`, `GOOGLE_CLIENT_ID`, `SESSION_SECRET`, `ROLLOVER_SECRET`,
`IP_SALT`, `PUBLIC_URL`. Presentation: `CURRENCY_SYMBOL`,
`BRAND_NAME`, `SHARE_TAG`, `SLATE_URL`. Locally, `DYNAMODB_ENDPOINT` points the SDK
at DynamoDB Local; leave it unset in production.

## Tests

`npm test` covers the parts that matter and needs no AWS:

- median + scoring math, rank bonus and tie-break, log-scale histogram;
- bid validation and last-write-wins edit;
- guest exclusion from the crowd price;
- rollover idempotency (two concurrent rollovers score exactly once; re-running is
  a no-op) and the VOID path — run against an in-memory repo.

## Ideas (explicitly out of scope for v1)

Not built, on purpose — parked here instead:

- Real content moderation for display names (v1 ships a tiny denylist).
- Push/email "the gavel has fallen" notifications.
- A web admin dashboard for the content queue (v1 is `content/lots.json` + `npm run
  sync`).
- Achievements / streaks / badges.
- Per-lot comments or reactions.
- Runtime LLM-generated items and generated lot imagery.
- Weekly / seasonal leaderboards beyond all-time + current month.
- Leaderboard beyond ~10k users → move off the rollover-time user scan to a
  DynamoDB Stream or a score-bucketed GSI (the read path stays the same).

