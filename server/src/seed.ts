import {
  scoreAuction,
  type Auction,
  type Bid,
  type LeaderboardEntry,
  type UserProfile,
} from "@nga/shared";
import { loadLots, syncLots } from "./content.js";
import { DynamoRepo } from "./db/dynamoRepo.js";
import { ensureTable } from "./db/table.js";
import { auctionWindow, monthOf } from "./domain/dates.js";
import { log } from "./log.js";

const FAKE_NAMES = [
  "Marigold",
  "Bartholomew",
  "Wren",
  "Cosmo",
  "Delphine",
  "Tobias",
  "Juniper",
  "Ezra",
  "Saffron",
];
// Nine signed bids (mean drifts high above the median — the whole joke) + a guest.
const FAKE_AMOUNTS = [12.5, 18, 20, 22, 25, 30, 45, 90, 250];

async function main(): Promise<void> {
  const repo = new DynamoRepo();
  await ensureTable();

  // 1) Populate the content queue from content/lots.json (idempotent).
  await syncLots(repo);
  const lots = loadLots();
  if (lots.length < 1) throw new Error("need at least 1 lot in content/lots.json");

  const now = new Date();
  const current = auctionWindow(now);
  const prev = auctionWindow(new Date(new Date(current.opensAt).getTime() - 1000));

  // 2) Sample CLOSED auction (lot #1) — a synthetic demo lot so the seed doesn't
  //    spend a real content lot; it just populates the reveal, history, and
  //    leaderboard on first boot. Re-seeding replaces it.
  const closed = {
    title: "A sample lot that already sold",
    description:
      "A demo lot from the first setup. It shows how a closed auction reveals its crowd price and the curve of where the bids landed. Add real lots to content/lots.json and re-seed to replace it.",
    imageUrl: undefined as string | undefined,
    emoji: undefined as string | undefined,
  };

  const bids: Bid[] = FAKE_AMOUNTS.map((amount, i) => {
    const t = new Date(new Date(prev.opensAt).getTime() + (i + 1) * 3_600_000).toISOString();
    return {
      userId: `seed:u${i + 1}`,
      displayName: FAKE_NAMES[i]!,
      amount,
      createdAt: t,
      updatedAt: t,
      isGuest: false,
    };
  });
  bids.push({
    userId: "guest:seedguest",
    displayName: "Guest",
    amount: 999_999, // wildly off — proves guests don't move the crowd price
    createdAt: new Date(new Date(prev.opensAt).getTime() + 100_000).toISOString(),
    updatedAt: new Date(new Date(prev.opensAt).getTime() + 100_000).toISOString(),
    isGuest: true,
    ipHash: "seedguesthash",
  });
  for (const b of bids) {
    await repo.putBid({
      date: prev.date,
      userId: b.userId,
      displayName: b.displayName,
      amount: b.amount,
      isGuest: b.isGuest,
      ipHash: b.ipHash,
      now: b.createdAt,
    });
  }

  const eligible = bids.filter((b) => !b.isGuest);
  const score = scoreAuction(eligible)!;
  const closedAuction: Auction = {
    date: prev.date,
    lotNumber: 1,
    status: "CLOSED",
    item: {
      title: closed.title,
      description: closed.description,
      emoji: closed.emoji,
      imageUrl: closed.imageUrl,
    },
    opensAt: prev.opensAt,
    closesAt: prev.closesAt,
    participantCount: bids.length,
    eligibleCount: eligible.length,
    stats: score.stats,
    histogram: score.histogram,
    top10: score.top10,
  };
  await repo.finalizeAuction(closedAuction);
  log.info(
    `seeded closed lot #1 — crowd ${score.stats.crowdPrice}, mean ${score.stats.mean.toFixed(2)}`,
  );

  // 3) Fake user profiles + leaderboards from the scored sample.
  const month = monthOf(prev.date);
  const profiles: UserProfile[] = score.scored.map((s) => ({
    id: s.userId,
    displayName: s.displayName,
    avatarUrl: s.avatarUrl,
    totalPoints: s.totalPoints,
    monthlyPoints: { [month]: s.totalPoints },
    auctionsPlayed: 1,
    wins: s.rank === 1 ? 1 : 0,
    createdAt: prev.opensAt,
  }));
  for (const p of profiles) await repo.putUser(p);

  const entry = (u: UserProfile, rank: number, points: number): LeaderboardEntry => ({
    rank,
    userId: u.id,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    points,
  });
  await repo.putLeaderboard(
    "alltime",
    [...profiles]
      .sort((a, b) => b.totalPoints - a.totalPoints)
      .map((u, i) => entry(u, i + 1, u.totalPoints)),
  );
  await repo.putLeaderboard(
    month,
    [...profiles]
      .sort((a, b) => (b.monthlyPoints[month] ?? 0) - (a.monthlyPoints[month] ?? 0))
      .map((u, i) => entry(u, i + 1, u.monthlyPoints[month] ?? 0)),
  );

  // 4) Live auction (lot #2) — activate the first real content lot (the beacon)
  //    for today's window, so the Today page shows it with its image.
  const live = lots[0]!;
  const liveItem = await repo.getItem(live.id);
  if (liveItem) await repo.putItem({ ...liveItem, status: "USED" });
  const liveAuction: Auction = {
    date: current.date,
    lotNumber: 2,
    status: "ACTIVE",
    item: {
      title: live.title,
      description: live.description,
      emoji: live.emoji,
      imageUrl: live.imageUrl,
    },
    opensAt: current.opensAt,
    closesAt: current.closesAt,
    participantCount: 0,
    eligibleCount: 0,
  };
  await repo.finalizeAuction(liveAuction);
  await repo.setLotSeq(2);
  log.info(`seeded live lot #2: ${live.title} (closes ${current.closesAt})`);
  log.info("✅ seed complete");
}

main().catch((e) => {
  log.error("seed failed", e);
  process.exit(1);
});
