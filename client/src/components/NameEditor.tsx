import { useState } from "react";
import { useStore } from "../store.js";

/** Edit-your-display-name panel. Rendered only when signed in. */
export function NameEditor() {
  const { me, setName } = useStore();
  const [value, setValue] = useState(me?.displayName ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!me) return null;

  const save = async () => {
    setMsg(null);
    setBusy(true);
    try {
      await setName(value.trim());
      setMsg("Saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel stack">
      <label className="eyebrow" htmlFor="name">
        Your display name
      </label>
      <div className="bid-row" style={{ marginTop: 12 }}>
        <div className="amount-field">
          <input
            id="name"
            value={value}
            maxLength={20}
            onChange={(e) => setValue(e.target.value)}
            style={{ fontFamily: "var(--serif)", fontSize: 18 }}
          />
        </div>
        <button className="btn btn-accent" disabled={busy} onClick={() => void save()}>
          Save
        </button>
      </div>
      {msg && (
        <div className="form-error" style={{ color: "var(--muted)" }}>
          {msg}
        </div>
      )}
    </div>
  );
}
