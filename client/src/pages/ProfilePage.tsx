import { NameEditor } from "../components/NameEditor.js";
import { formatMonth } from "../lib/format.js";
import { useStore } from "../store.js";

export function ProfilePage() {
  const { me, ready, signOut } = useStore();

  if (!ready) return <div className="loading">Loading…</div>;

  if (!me) {
    return (
      <div className="narrow">
        <h1 className="page-title">Your profile</h1>
        <p className="page-sub">Sign in with Google to name yourself and track your score.</p>
        <div className="empty">
          You're playing as a guest. Sign in from the top bar to get a profile.
        </div>
      </div>
    );
  }

  // yyyy-mm keys, most recent month first.
  const months = Object.entries(me.monthlyPoints ?? {}).sort(([a], [b]) => (a < b ? 1 : -1));

  return (
    <div className="narrow">
      <h1 className="page-title">{me.displayName}</h1>
      <p className="page-sub">Your standing at the Neptunian rostrum.</p>

      <div className="stat-grid cols-3">
        <div className="stat">
          <div className="k">Points</div>
          <div className="v">{me.totalPoints.toLocaleString("en-US")}</div>
        </div>
        <div className="stat">
          <div className="k">Wins</div>
          <div className="v">{me.wins.toLocaleString("en-US")}</div>
        </div>
        <div className="stat">
          <div className="k">Lots played</div>
          <div className="v">{me.auctionsPlayed.toLocaleString("en-US")}</div>
        </div>
      </div>

      <NameEditor />

      <div className="panel stack">
        <div className="eyebrow">Points by month</div>
        {months.length === 0 ? (
          <div className="empty" style={{ marginTop: 12 }}>
            No points yet. Bid on today's lot to get on the board.
          </div>
        ) : (
          <table className="rank-table" style={{ marginTop: 12 }}>
            <tbody>
              {months.map(([ym, pts]) => (
                <tr key={ym}>
                  <td className="name">{formatMonth(ym)}</td>
                  <td className="pts">{pts.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="stack" style={{ textAlign: "center" }}>
        <button className="btn btn-ghost" onClick={() => void signOut()}>
          Sign out
        </button>
      </div>
    </div>
  );
}
