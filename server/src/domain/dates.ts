import { ROLLOVER_UTC_HOUR } from "@nga/shared";

const DAY_MS = 24 * 60 * 60 * 1000;

export function fmtDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function monthOf(date: string): string {
  return date.slice(0, 7); // yyyy-mm
}

export interface AuctionWindow {
  date: string; // yyyy-mm-dd of the opening day (UTC)
  opensAt: string; // ISO
  closesAt: string; // ISO
}

/**
 * The auction window containing `now`. Windows run from ROLLOVER_UTC_HOUR:00 UTC
 * to the same time the next day. The date label is the opening day.
 */
export function auctionWindow(now: Date): AuctionWindow {
  let open = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), ROLLOVER_UTC_HOUR, 0, 0, 0),
  );
  if (now.getUTCHours() < ROLLOVER_UTC_HOUR) {
    open = new Date(open.getTime() - DAY_MS);
  }
  const close = new Date(open.getTime() + DAY_MS);
  return { date: fmtDate(open), opensAt: open.toISOString(), closesAt: close.toISOString() };
}
