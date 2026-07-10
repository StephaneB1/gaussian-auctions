import { Router } from "express";
import { repo } from "../db/index.js";
import { syncLots } from "../content.js";
import { fmtDate, monthOf } from "../domain/dates.js";
import { rewriteLeaderboards, runRollover } from "../domain/rollover.js";
import { h } from "./helpers.js";

/**
 * Dev-only simulation endpoints. Mounted ONLY when !config.isProd (see app.ts),
 * so these never exist in production. They drive the *real* code paths — the
 * daily rollover and the bid repo — rather than faking state, so what you see in
 * the panel is what production would do.
 */
export const devRouter = Router();

const DAY_MS = 24 * 60 * 60 * 1000;
const SIM_PREFIX = "dev:sim-";

// POST /internal/dev/reset — clear simulation residue: delete the sim users the
// seed-bids tool created, rebuild the leaderboards without them, and top the
// content queue back up. Real (Google) users are left untouched.
devRouter.post(
  "/reset",
  h(async (_req, res) => {
    const users = await repo.scanUsers();
    const sim = users.filter((u) => u.id.startsWith(SIM_PREFIX));
    for (const u of sim) await repo.deleteUser(u.id);

    // Rebuild both boards from the remaining users so sim names drop off.
    const month = monthOf(fmtDate(new Date()));
    await rewriteLeaderboards(repo, month);

    const queue = await syncLots(repo);
    const remaining = await repo.countQueuedItems();

    res.json({
      ok: true,
      removedUsers: sim.length,
      queueAdded: queue.added,
      queuedItems: remaining,
    });
  }),
);

// POST /internal/dev/advance — simulate the countdown reaching zero: close &
// score the active lot and open the next one. Runs the genuine rollover at a
// simulated "now" one second past the auction's NATURAL close (opensAt + 1 day),
// which is exactly what the daily cron does when the window turns over. Deriving
// from opensAt (not closesAt) keeps this correct even after /set-countdown has
// shortened closesAt for the near-end demo.
devRouter.post(
  "/advance",
  h(async (_req, res) => {
    const active = await repo.getActiveAuction();
    if (!active) {
      res.status(409).json({ error: "no active auction to advance" });
      return;
    }
    const naturalClose = new Date(active.opensAt).getTime() + DAY_MS;
    const simulatedNow = new Date(naturalClose + 1000);
    const result = await runRollover(repo, simulatedNow);
    const next = await repo.getActiveAuction();
    res.json({
      ok: true,
      closed: active.date,
      opened: next && next.date !== active.date ? next.date : null,
      ...result,
    });
  }),
);

// POST /internal/dev/set-countdown { seconds? } — bring the active lot's close
// time to now + N seconds so the client Countdown ticks down to zero on demand.
// Rewrites the record in place (status stays ACTIVE); does NOT close the lot —
// pair with /advance to see the reveal at the end (the panel does this).
devRouter.post(
  "/set-countdown",
  h(async (req, res) => {
    const active = await repo.getActiveAuction();
    if (!active) {
      res.status(409).json({ error: "no active auction" });
      return;
    }
    const seconds = Math.min(Math.max(Math.round(Number(req.body?.seconds ?? 5)), 1), 3600);
    const closesAt = new Date(Date.now() + seconds * 1000).toISOString();
    // finalizeAuction is a plain overwrite; with status ACTIVE the record keeps
    // its active-auction GSI entry, so it stays the current lot.
    await repo.finalizeAuction({ ...active, closesAt });
    res.json({ ok: true, date: active.date, closesAt, seconds });
  }),
);

// POST /internal/dev/seed-bids { count?, center? } — add N random eligible
// (signed-in) bids to the active lot so there's a crowd to score and reveal.
// Sim users are namespaced "dev:sim-*" so they're easy to tell apart.
devRouter.post(
  "/seed-bids",
  h(async (req, res) => {
    const active = await repo.getActiveAuction();
    if (!active) {
      res.status(409).json({ error: "no active auction" });
      return;
    }
    const count = Math.min(Math.max(Math.round(Number(req.body?.count ?? 25)), 1), 500);
    const center = Math.max(Number(req.body?.center ?? 100), 1);
    const now = new Date().toISOString();
    const stamp = Date.now();

    for (let i = 0; i < count; i++) {
      // Spread bids roughly 0.3x–2x the center so the median/histogram look real.
      const amount = Math.round(center * (0.3 + Math.random() * 1.7) * 100) / 100;
      await repo.putBid({
        date: active.date,
        userId: `dev:sim-${stamp}-${i}`,
        displayName: `Sim ${i + 1}`,
        amount: Math.max(amount, 0.01),
        isGuest: false,
        now,
      });
    }

    const participantCount = await repo.countBids(active.date);
    res.json({ ok: true, added: count, date: active.date, participantCount });
  }),
);
