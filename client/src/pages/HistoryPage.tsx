import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { HistoryItem } from "@nga/shared";
import { api } from "../api.js";
import { formatDate, formatMoney } from "../lib/format.js";
import { useStore } from "../store.js";

/** Lot thumbnail: the cut-out image, falling back to the emoji if art is missing. */
function Thumb({ src, emoji }: { src?: string; emoji?: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <span className="em">{emoji ?? "🔨"}</span>;
  return (
    <img className="hist-thumb" src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
  );
}

export function HistoryPage() {
  const { config } = useStore();
  const sym = config?.currencySymbol ?? "$";
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState(false);

  const loadMore = async (c: string | null) => {
    setLoading(true);
    const res = await api.history(c);
    setItems((prev) => (c ? [...prev, ...res.items] : res.items));
    setCursor(res.cursor);
    setDone(!res.cursor);
    setLoading(false);
  };

  useEffect(() => {
    void loadMore(null);
  }, []);

  return (
    <div className="narrow">
      <h1 className="page-title">The record</h1>
      <p className="page-sub">Every lot that has already gone under the gavel.</p>

      {items.length === 0 && !loading && <div className="empty">No closed lots yet.</div>}

      {items.map((it) => (
        <Link key={it.date} to={`/lot/${it.date}`} className="hist-item">
          <span className="hist-stub">
            <Thumb src={it.imageUrl} emoji={it.emoji} />
          </span>
          <span className="hist-perf" aria-hidden="true" />
          <span className="body">
            <span className="t">{it.title}</span>
            <span className="m">
              {formatDate(it.date)}
              {it.winner ? ` · won by ${it.winner.displayName}` : ""}
            </span>
          </span>
          <span className="hist-perf" aria-hidden="true" />
          <span className="price">
            <span className="pv">
              {it.crowdPrice != null ? formatMoney(sym, it.crowdPrice) : "No sale"}
            </span>
            <span className="v">{it.crowdPrice != null ? "crowd" : "unsold"}</span>
          </span>
        </Link>
      ))}

      {loading && <div className="loading">Loading…</div>}
      {!done && !loading && items.length > 0 && (
        <div style={{ marginTop: 20, textAlign: "center" }}>
          <button className="btn" onClick={() => void loadMore(cursor)}>
            Load more
          </button>
        </div>
      )}
    </div>
  );
}
