/** Formatting helpers — money (imaginary), dates, countdown, and the share grid. */

import { BID } from "@nga/shared";

export function formatMoney(symbol: string, n: number): string {
  const hasFraction = Math.round(n * 100) % 100 !== 0;
  return (
    symbol +
    n.toLocaleString("en-US", {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
}

/**
 * Sanitize and group a bid string as the user types. Keeps digits only, a single
 * decimal point, and at most two fractional digits; groups the integer part with
 * thousands separators. "1240" -> "1,240", "12.5" -> "12.5", "abc" -> "".
 */
export function formatBidInput(raw: string): string {
  let s = raw.replace(/[^\d.]/g, "");
  const firstDot = s.indexOf(".");
  let hasDot = firstDot !== -1;
  if (hasDot) {
    // collapse any further dots the user typed
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, "");
  }
  const [intRaw = "", fracInit = ""] = s.split(".");
  let fracRaw = fracInit;
  let intPart = intRaw.replace(/^0+(?=\d)/, ""); // drop leading zeros, keep a lone 0
  fracRaw = fracRaw.slice(0, BID.DECIMALS);

  // Cap at the maximum allowed bid. The integer part alone can't exceed MAX, and
  // once it reaches MAX no fractional part is allowed either.
  if (intPart !== "" && Number(intPart) >= BID.MAX) {
    intPart = String(BID.MAX);
    fracRaw = "";
    hasDot = false;
  }

  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (!hasDot) return grouped;
  return `${grouped === "" ? "0" : grouped}.${fracRaw}`;
}

/** Numeric value of a formatted bid string ("" or invalid -> NaN). */
export function parseBidAmount(display: string): number {
  const cleaned = display.replace(/,/g, "");
  return cleaned === "" || cleaned === "." ? NaN : Number(cleaned);
}

/** yyyy-mm-dd -> "July 4, 2026" (interpreted as UTC). */
export function formatDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "2026-07" -> "July 2026". Falls back to the raw key if it can't be parsed. */
export function formatMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

export interface Remaining {
  done: boolean;
  label: string; // "05:12:44" or "1d 05:12:44"
}

export function timeUntil(closesAtIso: string, now = Date.now()): Remaining {
  let ms = new Date(closesAtIso).getTime() - now;
  if (ms <= 0) return { done: true, label: "00:00:00" };
  const days = Math.floor(ms / 86_400_000);
  ms -= days * 86_400_000;
  const h = Math.floor(ms / 3_600_000);
  ms -= h * 3_600_000;
  const m = Math.floor(ms / 60_000);
  ms -= m * 60_000;
  const s = Math.floor(ms / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const hms = `${pad(h)}:${pad(m)}:${pad(s)}`;
  return { done: false, label: days > 0 ? `${days}d ${hms}` : hms };
}

/** Percent the bid was off the crowd price (linear, absolute). */
export function pctOff(bid: number, crowd: number): number {
  if (crowd <= 0) return 0;
  return Math.round((Math.abs(bid - crowd) / crowd) * 100);
}

export function medalFor(rank: number | null, points: number): string {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return points > 0 ? "🎟️" : "🫥";
}

/** Wordle-style share text: "TNGA #42 🏺 3% off the crowd 🥈 host". */
export function shareGrid(opts: {
  shareTag: string;
  lotNumber: number;
  emoji?: string;
  pct: number;
  rank: number | null;
  points: number;
  host: string;
  url: string;
}): string {
  const medal = medalFor(opts.rank, opts.points);
  const badge = opts.emoji ? `${opts.emoji} ` : "";
  const line = `${opts.shareTag} #${opts.lotNumber} ${badge}${opts.pct}% off the crowd ${medal} ${opts.host}`;
  return `${line}\n${opts.url}`;
}
