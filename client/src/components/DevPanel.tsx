import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

/**
 * Dev-only simulation panel. Rendered by Layout only under import.meta.env.DEV,
 * and the endpoints it calls are mounted server-side only when !isProd — so this
 * has no presence in production. It drives the real rollover / bid paths.
 */
async function post<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data as T;
}

export function DevPanel() {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(25);
  const [center, setCenter] = useState(100);
  const [seconds, setSeconds] = useState(5);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const revealTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (revealTimer.current) window.clearTimeout(revealTimer.current);
    },
    [],
  );

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMsg(null);
    try {
      const m = await fn();
      setMsg(m);
      window.dispatchEvent(new Event("nga:refresh"));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed.");
    } finally {
      setBusy(false);
    }
  };

  const seed = () =>
    run(async () => {
      const r = await post<{ added: number; participantCount: number }>("/internal/dev/seed-bids", {
        count,
        center,
      });
      return `Seeded ${r.added} bids · ${r.participantCount} total`;
    });

  const reset = () =>
    run(async () => {
      const r = await post<{ removedUsers: number; queuedItems: number }>("/internal/dev/reset");
      window.dispatchEvent(new Event("nga:refresh"));
      return `Removed ${r.removedUsers} sim user(s) · ${r.queuedItems} lots queued`;
    });

  const advance = () =>
    run(async () => {
      const r = await post<{ closed: string; opened: string | null }>("/internal/dev/advance");
      const summary = `Closed ${r.closed} → ${r.opened ? `opened ${r.opened}` : "queue empty!"}`;
      if (r.closed) nav(`/lot/${r.closed}`); // jump to the reveal of the lot we just closed
      return summary;
    });

  // Shorten the live countdown to N seconds so you can watch it run out, then
  // (just before zero) close + reveal the lot. Firing the reveal ~0.3s early
  // unmounts the live page before its own zero-tick, avoiding a rollover race.
  const nearEnd = () =>
    run(async () => {
      const r = await post<{ date: string }>("/internal/dev/set-countdown", { seconds });
      nav("/"); // make sure the live lot (with its countdown) is on screen
      window.dispatchEvent(new Event("nga:refresh"));
      if (revealTimer.current) window.clearTimeout(revealTimer.current);
      revealTimer.current = window.setTimeout(
        () => {
          void post("/internal/dev/advance").catch(() => {});
          nav(`/lot/${r.date}`);
        },
        Math.max(seconds * 1000 - 300, 200),
      );
      return `Countdown → ${seconds}s on ${r.date}, revealing at zero`;
    });

  if (!open) {
    return (
      <button className="dev-fab" onClick={() => setOpen(true)} title="Dev simulation panel">
        ⚙ dev
      </button>
    );
  }

  return (
    <div className="dev-panel">
      <div className="dev-head">
        <span>⚙ Simulation</span>
        <button className="dev-x" onClick={() => setOpen(false)} aria-label="Close">
          ×
        </button>
      </div>

      <div className="dev-section">
        <div className="dev-row">
          <label>
            Count
            <input
              type="number"
              min={1}
              max={500}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
          </label>
          <label>
            Center
            <input
              type="number"
              min={1}
              value={center}
              onChange={(e) => setCenter(Number(e.target.value))}
            />
          </label>
        </div>
        <button className="dev-btn" disabled={busy} onClick={() => void seed()}>
          🎲 Seed bids on active lot
        </button>
      </div>

      <div className="dev-section">
        <div className="dev-row">
          <label>
            Seconds
            <input
              type="number"
              min={1}
              max={3600}
              value={seconds}
              onChange={(e) => setSeconds(Number(e.target.value))}
            />
          </label>
        </div>
        <button className="dev-btn" disabled={busy} onClick={() => void nearEnd()}>
          ⏱ Near end → watch it run out
        </button>
        <p className="dev-hint">Shortens the live countdown, then reveals the lot at zero.</p>
      </div>

      <div className="dev-section">
        <button className="dev-btn dev-btn-accent" disabled={busy} onClick={() => void advance()}>
          ⏭ End countdown → next lot
        </button>
        <p className="dev-hint">
          Closes &amp; scores the live lot now, opens the next, jumps to the reveal.
        </p>
      </div>

      <div className="dev-section">
        <button className="dev-btn" disabled={busy} onClick={() => void reset()}>
          🧹 Reset sim data
        </button>
        <p className="dev-hint">
          Deletes <code>dev:sim-*</code> users, rebuilds boards, refills the queue.
        </p>
      </div>

      {msg && <div className="dev-msg">{msg}</div>}
    </div>
  );
}
