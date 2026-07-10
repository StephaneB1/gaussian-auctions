import {
  QUEUE_LOW_WATERMARK,
  TOP_N_LEADERBOARD,
  scoreAuction,
  type Auction,
  type LeaderboardEntry,
  type UserProfile,
  type ScoredBid,
} from "@nga/shared";
import type { Repo } from "../db/repo.js";
import { log } from "../log.js";
import { auctionWindow, monthOf } from "./dates.js";

/**
 * Idempotent daily rollover. Safe to call from the lazy middleware, on boot,
 * and from POST /internal/rollover — concurrent callers converge on one result.
 *
 * Idempotency guard: `tryCloseAuction` is a conditional ACTIVE->CLOSED write.
 * Only one caller wins it, so scoring + user updates happen exactly once.
 * Creating the next auction is guarded by `activateAuction`'s attribute_not_exists.
 */
export async function runRollover(
  repo: Repo,
  now: Date = new Date(),
): Promise<{ changed: boolean }> {
  const nowIso = now.toISOString();
  const active = await repo.getActiveAuction();
  const target = auctionWindow(now);

  // The active auction is already the current window — nothing to do.
  if (active && active.date === target.date) return { changed: false };

  let changed = false;

  // 1) Close & score the outgoing auction (once, whoever wins the conditional).
  if (active && active.closesAt <= nowIso) {
    const won = await repo.tryCloseAuction(active.date);
    if (won) {
      await closeAndScore(repo, active);
      changed = true;
    }
  }

  // 2) Ensure the target window has an auction (idempotent create).
  const existing = await repo.getAuction(target.date);
  if (!existing) {
    const item = await repo.getNextQueuedItem();
    if (!item) {
      log.error("Content queue is EMPTY — cannot open a new auction. Add items!");
    } else {
      const lotNumber = await repo.nextLotNumber();
      const auction: Auction = {
        date: target.date,
        lotNumber,
        status: "ACTIVE",
        item: {
          title: item.title,
          description: item.description,
          emoji: item.emoji,
          imageUrl: item.imageUrl,
        },
        opensAt: target.opensAt,
        closesAt: target.closesAt,
        participantCount: 0,
        eligibleCount: 0,
      };
      const created = await repo.activateAuction(auction, item.id);
      if (created) {
        changed = true;
        log.info(`Opened auction ${target.date} (lot #${lotNumber}): ${item.title}`);
        const remaining = await repo.countQueuedItems();
        if (remaining < QUEUE_LOW_WATERMARK) {
          log.warn(`⚠️  CONTENT QUEUE LOW: only ${remaining} item(s) left — add more soon!`);
        }
      }
    }
  }

  return { changed };
}

async function closeAndScore(repo: Repo, active: Auction): Promise<void> {
  const bids = await repo.getBids(active.date);
  const eligible = bids.filter((b) => !b.isGuest); // guests excluded from the crowd
  const score = scoreAuction(eligible);

  const finalized: Auction = {
    ...active,
    status: score ? "CLOSED" : "VOID",
    participantCount: bids.length,
    eligibleCount: eligible.length,
  };

  if (score) {
    finalized.stats = score.stats;
    finalized.histogram = score.histogram;
    finalized.top10 = score.top10;
    await applyUserResults(repo, active, score.scored);
    await rewriteLeaderboards(repo, monthOf(active.date));
  }

  await repo.finalizeAuction(finalized);
  log.info(
    `Closed auction ${active.date} (lot #${active.lotNumber}) — ${
      score ? `scored, crowd ${score.stats.crowdPrice}` : "VOID (no eligible bids)"
    }; ${eligible.length} eligible / ${bids.length} total`,
  );
}

async function applyUserResults(repo: Repo, auction: Auction, scored: ScoredBid[]): Promise<void> {
  const month = monthOf(auction.date);
  const existing = await repo.getUsers(scored.map((s) => s.userId));

  for (const s of scored) {
    const u: UserProfile = existing.get(s.userId) ?? {
      id: s.userId,
      displayName: s.displayName,
      avatarUrl: s.avatarUrl,
      totalPoints: 0,
      monthlyPoints: {},
      auctionsPlayed: 0,
      wins: 0,
      createdAt: auction.opensAt,
    };
    u.totalPoints += s.totalPoints;
    u.monthlyPoints[month] = (u.monthlyPoints[month] ?? 0) + s.totalPoints;
    u.auctionsPlayed += 1;
    if (s.rank === 1) u.wins += 1;
    u.displayName = s.displayName;
    u.avatarUrl = s.avatarUrl;
    await repo.putUser(u);
  }
}

/**
 * Rewrite the cached top-100 leaderboards. A full user scan is acceptable under
 * ~10k users (a handful of pages, once a day). Cutover path beyond that: add a
 * GSI keyed on a bucketed score, or maintain the board from a DynamoDB Stream —
 * either way the read side (GET /api/leaderboard) stays unchanged.
 */
export async function rewriteLeaderboards(repo: Repo, month: string): Promise<void> {
  const users = await repo.scanUsers();

  const entry = (u: UserProfile, rank: number, points: number): LeaderboardEntry => ({
    rank,
    userId: u.id,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    points,
  });

  const allTime = [...users]
    .sort((a, b) => b.totalPoints - a.totalPoints)
    .slice(0, TOP_N_LEADERBOARD)
    .map((u, i) => entry(u, i + 1, u.totalPoints));
  await repo.putLeaderboard("alltime", allTime);

  const monthly = users
    .filter((u) => (u.monthlyPoints[month] ?? 0) > 0)
    .sort((a, b) => (b.monthlyPoints[month] ?? 0) - (a.monthlyPoints[month] ?? 0))
    .slice(0, TOP_N_LEADERBOARD)
    .map((u, i) => entry(u, i + 1, u.monthlyPoints[month] ?? 0));
  await repo.putLeaderboard(month, monthly);
}
