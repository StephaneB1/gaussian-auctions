import type { ReactNode } from "react";
import type { Auction } from "@nga/shared";
import { formatDate } from "../lib/format.js";
import { LotImage } from "./LotImage.js";

/**
 * The lot ticket: engraving plate on the left, catalogue entry on the right.
 * `footer` slots into the foot of the entry column — the sealed-bid panel on the
 * live sale, nothing on the reveal.
 */
export function LotCard({ auction, footer }: { auction: Auction; footer?: ReactNode }) {
  const { item } = auction;
  return (
    <div className="lot-card">
      <div className="lot-grid">
        <div className="lot-media">
          <div className="lot-media-top">
            <span>{formatDate(auction.date)}</span>
          </div>
          <div className="lot-frame">
            {item.imageUrl ? (
              <LotImage src={item.imageUrl} alt={item.title} />
            ) : (
              <div className="lot-emoji-frame">
                <span className="lot-emoji">{item.emoji ?? "🔨"}</span>
              </div>
            )}
          </div>
        </div>

        <div className="lot-body">
          <h1 className="lot-headline">{item.title}</h1>
          <p className="lot-copy">{item.description}</p>
          <div className="lot-appraisal">
            <span className="tag">Estimate withheld</span>. The house does not appraise, so the
            crowd sets the price.
          </div>
          {auction.stats && (
            <div className="lot-crowd">
              <span className="lot-crowd-k">Crowd price · the median</span>
            </div>
          )}
          {footer}
        </div>
      </div>
    </div>
  );
}
