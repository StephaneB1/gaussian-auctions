import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import type { LotResponse } from "@nga/shared";
import { api } from "../api.js";
import { LotCard } from "../components/LotCard.js";
import { Reveal } from "../components/Reveal.js";
import { getGuess } from "../lib/localGuess.js";
import { useStore } from "../store.js";

const ChevronLeft = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M15 5l-7 7 7 7"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
const ChevronRight = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M9 5l7 7-7 7"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export function LotPage() {
  const { date = "" } = useParams();
  const { config } = useStore();
  const sym = config?.currencySymbol ?? "$";
  const [data, setData] = useState<LotResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setErr(null);
    api
      .lot(date)
      .then(setData)
      .catch((e) => setErr(e instanceof Error ? e.message : "Not found."));
  }, [date]);

  if (err) return <div className="empty">{err}</div>;
  if (!data) return <div className="loading">Retrieving the record…</div>;

  const { auction, yourResult, neighbors, amounts } = data;
  const live = auction.status === "ACTIVE" || auction.status === "QUEUED";
  const sold = !live && auction.status !== "VOID" && !!auction.stats;

  // The reveal lives in the ticket's right column (where the sale shows the bid).
  let footer: ReactNode;
  if (live) {
    footer = (
      <div className="reveal-note">
        This lot is still live and its bids are sealed. <Link to="/">Place your bid →</Link>
      </div>
    );
  } else if (!sold) {
    footer = (
      <div className="reveal-note">
        No sale. Not a single bid came in, so the lot goes back to the vault unsold.
      </div>
    );
  } else {
    // A guest who guessed locally (server-side guest bidding off) sees their own
    // result computed on the client — it never counted toward the crowd.
    const localGuess = yourResult ? null : getGuess(date);
    footer = (
      <Reveal
        auction={auction}
        amounts={amounts}
        symbol={sym}
        yourResult={yourResult}
        localGuess={localGuess}
      />
    );
  }

  return (
    <div className={`sale${sold ? " reveal-mode" : ""}`}>
      {neighbors.prev && (
        <Link
          className="lot-nav lot-nav--prev"
          to={`/lot/${neighbors.prev}`}
          aria-label="Previous lot"
        >
          <ChevronLeft />
        </Link>
      )}
      {neighbors.next && (
        <Link className="lot-nav lot-nav--next" to={`/lot/${neighbors.next}`} aria-label="Next lot">
          <ChevronRight />
        </Link>
      )}
      <LotCard auction={auction} footer={footer} />
    </div>
  );
}
