import type { Auction, LotResponse } from "@nga/shared";
import { formatMoney, medalFor, pctOff } from "../lib/format.js";
import { useCountUp } from "../lib/useCountUp.js";
import { Confetti } from "./Confetti.js";
import { Histogram } from "./Histogram.js";

type YourResult = NonNullable<LotResponse["yourResult"]>;

/** The staged reveal shown in the ticket's right column once a lot has closed. */
export function Reveal({
  auction,
  amounts,
  symbol,
  yourResult,
  localGuess,
}: {
  auction: Auction;
  amounts: number[];
  symbol: string;
  yourResult: YourResult | null;
  localGuess: number | null;
}) {
  const stats = auction.stats!;
  const winner = auction.top10?.[0] ?? null;
  const yourBid = yourResult?.amount ?? localGuess ?? null;

  // Confetti celebrates YOUR outcome — a big burst for a podium finish, a softer
  // one for any participation. Just browsing an old lot? No confetti.
  // In dev, ?confetti=1 forces it so the burst can be tested without a bid.
  const forceConfetti =
    import.meta.env.DEV && new URLSearchParams(window.location.search).has("confetti");
  const participated = yourResult != null || localGuess != null || forceConfetti;
  const podium = (yourResult?.rank != null && yourResult.rank <= 3) || forceConfetti;

  return (
    <div className="reveal">
      {amounts.length > 0 && (
        <Histogram animate amounts={amounts} stats={stats} symbol={symbol} yourBid={yourBid} />
      )}

      {winner && (
        <div className="winner-plaque">
          <span className="wp-medal" aria-hidden="true">
            🥇
          </span>
          <span className="wp-body">
            <span className="wp-name">{winner.displayName}</span>
            <span className="wp-meta">
              bid {formatMoney(symbol, winner.bid)} · {winner.points} pts
            </span>
          </span>
          <span className="wp-label">closest to the crowd</span>
        </div>
      )}

      {yourResult ? (
        <YourResultCard result={yourResult} crowd={stats.crowdPrice} symbol={symbol} />
      ) : localGuess != null ? (
        <div className="reveal-you">
          Your guess <b>{formatMoney(symbol, localGuess)}</b> ·{" "}
          {pctOff(localGuess, stats.crowdPrice)}% off · saved on this device
        </div>
      ) : null}

      {participated && <Confetti big={podium} />}
    </div>
  );
}

function reactionFor(pct: number, rank: number | null): string {
  if (rank === 1) return "You read the room best. 🥇";
  if (pct === 0) return "Bang on the crowd.";
  if (pct <= 5) return "A whisker off the median.";
  if (pct <= 15) return "Well judged.";
  if (pct <= 40) return "In the room.";
  return "Wide of the crowd this time.";
}

function YourResultCard({
  result,
  crowd,
  symbol,
}: {
  result: YourResult;
  crowd: number;
  symbol: string;
}) {
  const points = useCountUp(result.points, { delayMs: 1500, durationMs: 800 });
  const pct = pctOff(result.amount, crowd);
  return (
    <div className={`reveal-you-card${result.rank === 1 ? " is-winner" : ""}`}>
      <div className="ry-reaction">{reactionFor(pct, result.rank)}</div>
      <div className="ry-stats">
        <span>
          You bid <b>{formatMoney(symbol, result.amount)}</b>
        </span>
        <span className="ry-off">{pct}% off</span>
        <span className="ry-pts">
          {Math.round(points)} pts{" "}
          <span className="ry-medal">{medalFor(result.rank, result.points)}</span>
        </span>
      </div>
      {result.isGuest && <div className="ry-note">Guest bid — counted for you, not the crowd.</div>}
    </div>
  );
}
