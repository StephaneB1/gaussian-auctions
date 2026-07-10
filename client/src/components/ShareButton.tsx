import { useState } from "react";
import type { Auction, LotResponse } from "@nga/shared";
import { pctOff, shareGrid } from "../lib/format.js";
import { useStore } from "../store.js";

export function ShareButton({
  auction,
  result,
}: {
  auction: Auction;
  result: NonNullable<LotResponse["yourResult"]>;
}) {
  const { config } = useStore();
  const [toast, setToast] = useState<string | null>(null);

  const onShare = async () => {
    const crowd = auction.stats?.crowdPrice ?? result.amount;
    const text = shareGrid({
      shareTag: config?.shareTag ?? "TNGA",
      lotNumber: auction.lotNumber,
      emoji: auction.item.emoji,
      pct: pctOff(result.amount, crowd),
      rank: result.rank,
      points: result.points,
      host: window.location.host,
      url: `${window.location.origin}/lot/${auction.date}`,
    });
    try {
      if (navigator.share) {
        await navigator.share({ text });
      } else {
        await navigator.clipboard.writeText(text);
        setToast("Copied to clipboard");
        setTimeout(() => setToast(null), 1800);
      }
    } catch {
      /* user dismissed the share sheet — nothing to do */
    }
  };

  return (
    <>
      <button className="btn btn-accent btn-block" onClick={() => void onShare()}>
        Share your result
      </button>
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
