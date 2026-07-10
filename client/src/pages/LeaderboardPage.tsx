import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { LeaderboardEntry } from "@nga/shared";
import { api } from "../api.js";
import { useStore } from "../store.js";

function currentMonthUtc(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function LeaderboardPage() {
  const { me } = useStore();
  const month = currentMonthUtc();
  const [period, setPeriod] = useState<string>("alltime");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .leaderboard(period)
      .then((r) => setEntries(r.entries))
      .finally(() => setLoading(false));
  }, [period]);

  return (
    <div className="narrow">
      <h1 className="page-title">Standing of the crowd</h1>
      <p className="page-sub">Signed-in bidders only. Guests bid for glory, not points.</p>

      <div className="tabs">
        <button
          className={`tab ${period === "alltime" ? "active" : ""}`}
          onClick={() => setPeriod("alltime")}
        >
          All time
        </button>
        <button
          className={`tab ${period === month ? "active" : ""}`}
          onClick={() => setPeriod(month)}
        >
          This month
        </button>
      </div>

      {loading ? (
        <div className="loading">Tallying…</div>
      ) : entries.length === 0 ? (
        <div className="empty">No scores yet. Be the first.</div>
      ) : (
        <div className="rank-scroll">
          <table className="rank-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Bidder</th>
                <th style={{ textAlign: "right" }}>Points</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.userId} className={me && e.userId === me.id ? "me-row" : ""}>
                  <td className={`rk ${e.rank <= 3 ? "podium" : ""}`}>{e.rank}</td>
                  <td>
                    <span className="name">
                      {me && e.userId === me.id ? (
                        <Link to="/me" className="me-name">
                          {e.displayName}
                        </Link>
                      ) : (
                        e.displayName
                      )}
                    </span>
                  </td>
                  <td className="pts">{e.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
