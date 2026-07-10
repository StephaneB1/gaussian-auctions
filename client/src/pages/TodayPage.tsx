import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { bidAmountSchema, type CurrentAuctionResponse } from "@nga/shared";
import { api, ApiError } from "../api.js";
import { LotCard } from "../components/LotCard.js";
import { Countdown } from "../components/Countdown.js";
import { GoogleButton } from "../components/SignIn.js";
import { formatBidInput, parseBidAmount } from "../lib/format.js";
import { getGuess, setGuess } from "../lib/localGuess.js";
import { useStore } from "../store.js";

/** Caret index in `formatted` after `sig` significant (non-comma) characters. */
function caretAfterSignificant(formatted: string, sig: number): number {
  if (sig <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (formatted[i] !== ",") seen++;
    if (seen >= sig) return i + 1;
  }
  return formatted.length;
}

export function TodayPage() {
  const { config, me } = useStore();
  const sym = config?.currencySymbol ?? "$";
  const [data, setData] = useState<CurrentAuctionResponse | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [, bump] = useReducer((n: number) => n + 1, 0);

  const load = useCallback(async () => {
    try {
      setData(await api.current());
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : "Could not load the lot.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // The dev simulation panel fires this after seeding bids / advancing lots.
  useEffect(() => {
    const onRefresh = () => void load();
    window.addEventListener("nga:refresh", onRefresh);
    return () => window.removeEventListener("nga:refresh", onRefresh);
  }, [load]);

  if (loadErr) return <div className="empty">{loadErr}</div>;
  if (!data) return <div className="loading">Unsealing today's lot…</div>;

  const { auction, yourBid } = data;
  // Guests guess locally once server-side guest bidding is turned off.
  const guestLocal = !!config?.disableGuestBid && !me;
  const current = guestLocal ? getGuess(auction.date) : (yourBid?.amount ?? null);

  const onSubmit = async (amount: number) => {
    if (guestLocal) {
      setGuess(auction.date, amount);
      bump(); // re-read the stored guess
      return;
    }
    setData(await api.bid(amount));
  };

  return (
    <div className="sale">
      <LotCard
        auction={auction}
        footer={
          <SealBlock
            symbol={sym}
            closesAt={auction.closesAt}
            onDone={load}
            current={current}
            participantCount={auction.participantCount}
            onSubmit={onSubmit}
            localMode={guestLocal}
          />
        }
      />

      {!me && (
        <div className="guest-note">
          <span>
            {guestLocal
              ? "Playing as a guest. Your guess is saved on this device only. Sign in to bid for real and climb the standings."
              : "Playing as a guest. Sign in so your bid counts toward the crowd price."}
          </span>
          <GoogleButton />
        </div>
      )}
    </div>
  );
}

function SealBlock({
  symbol,
  closesAt,
  onDone,
  current,
  participantCount,
  onSubmit,
  localMode,
}: {
  symbol: string;
  closesAt: string;
  onDone: () => void;
  current: number | null;
  participantCount: number;
  onSubmit: (amount: number) => Promise<void>;
  localMode: boolean;
}) {
  const [editing, setEditing] = useState(current === null);
  const [amount, setAmount] = useState(current !== null ? formatBidInput(String(current)) : "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [justSealed, setJustSealed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const caretRef = useRef<number | null>(null);

  useEffect(() => {
    if (current !== null && !editing) setAmount(formatBidInput(String(current)));
  }, [current, editing]);

  // Restore the caret after a reformat so grouping commas don't make it jump.
  useLayoutEffect(() => {
    if (caretRef.current != null && inputRef.current) {
      inputRef.current.setSelectionRange(caretRef.current, caretRef.current);
      caretRef.current = null;
    }
  }, [amount]);

  const onAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const caret = el.selectionStart ?? el.value.length;
    const sigBefore = el.value.slice(0, caret).replace(/,/g, "").length;
    const formatted = formatBidInput(el.value);
    caretRef.current = caretAfterSignificant(formatted, sigBefore);
    setAmount(formatted);
  };

  const submit = async () => {
    setErr(null);
    const value = parseBidAmount(amount);
    const parsed = bidAmountSchema.safeParse(value);
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? "Enter a valid amount.");
      return;
    }
    setBusy(true);
    try {
      await onSubmit(parsed.data);
      setJustSealed(true);
      setEditing(false);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Could not place your bid.");
    } finally {
      setBusy(false);
    }
  };

  const bidders = `${participantCount} ${participantCount === 1 ? "bidder" : "bidders"} · everyone bids blind`;

  // Sealed and not editing — the bid is locked behind a wax seal, clearly not an
  // editable field. A stamp animation plays the moment it's freshly sealed.
  if (current !== null && !editing) {
    return (
      <div className="seal">
        <div className="seal-head">
          <span className="seal-label">{localMode ? "Your guess" : "Your sealed bid"}</span>
          <Countdown inline closesAt={closesAt} onDone={onDone} />
        </div>
        <div className={`sealed-bid${justSealed ? " is-sealing" : ""}`}>
          <span className="wax" aria-hidden="true">
            N
          </span>
          <span className="sealed-amount">
            <span className="cur">{symbol}</span>
            {formatBidInput(String(current))}
          </span>
          <span className="sealed-tag">{localMode ? "Saved" : "Sealed"}</span>
        </div>
        <div className="sealed-foot">
          <span className="note">
            {localMode
              ? "Saved on this device. Sign in to make it count."
              : "No one sees your number until the gavel."}
          </span>
          <button
            className="seal-change"
            onClick={() => {
              setAmount(formatBidInput(String(current)));
              setJustSealed(false);
              setEditing(true);
            }}
          >
            {localMode ? "Change guess" : "Change bid"}
          </button>
        </div>
        <div className="seal-meta">{bidders}</div>
      </div>
    );
  }

  return (
    <div className="seal">
      <div className="seal-head">
        <label className="seal-label" htmlFor="bid">
          {current === null
            ? localMode
              ? "Your guess"
              : "Your sealed bid"
            : localMode
              ? "New guess"
              : "New sealed bid"}
        </label>
        <Countdown inline closesAt={closesAt} onDone={onDone} />
      </div>
      <div className="seal-row">
        <div className="seal-field">
          <span className="cur">{symbol}</span>
          <input
            id="bid"
            ref={inputRef}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={amount}
            onChange={onAmountChange}
            onKeyDown={(e) => e.key === "Enter" && void submit()}
            autoFocus
          />
        </div>
        <button className="seal-btn" disabled={busy} onClick={() => void submit()}>
          {busy ? (localMode ? "Saving…" : "Sealing…") : localMode ? "Save guess" : "Seal bid"}
        </button>
      </div>
      {err && <div className="form-error">{err}</div>}
      <p className="seal-help">
        {localMode ? "Your guess stays on this device only. " : "No one sees your number. "}
        Change it as many times as you like until the gavel falls at 12:00&nbsp;UTC. You&rsquo;re
        guessing the crowd&rsquo;s <b>median</b>, not the value.
      </p>
      {current !== null ? (
        <button className="seal-cancel" onClick={() => setEditing(false)}>
          Cancel
        </button>
      ) : (
        <div className="seal-meta">{bidders}</div>
      )}
    </div>
  );
}
