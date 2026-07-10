/**
 * Local guesses for guests when server-side guest bidding is disabled. Kept in
 * localStorage, one amount per auction date, bounded so it can't grow forever.
 * These never touch the server or the crowd price — they just let a guest play
 * and see how close they were on the reveal (the viral hook).
 */
const KEY = "nga:guesses";
const MAX = 60; // keep at most this many recent dates

type Guesses = Record<string, number>;

function read(): Guesses {
  try {
    const raw = localStorage.getItem(KEY);
    const obj = raw ? (JSON.parse(raw) as unknown) : {};
    return obj && typeof obj === "object" ? (obj as Guesses) : {};
  } catch {
    return {};
  }
}

export function getGuess(date: string): number | null {
  const v = read()[date];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function setGuess(date: string, amount: number): void {
  const g = read();
  g[date] = amount;
  // keep only the newest MAX dates (dates sort lexicographically = chronologically)
  const kept = Object.keys(g).sort().slice(-MAX);
  const out: Guesses = {};
  for (const d of kept) out[d] = g[d]!;
  try {
    localStorage.setItem(KEY, JSON.stringify(out));
  } catch {
    /* storage full or blocked — a lost local guess is harmless */
  }
}
