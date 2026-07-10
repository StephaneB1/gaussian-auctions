import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../store.js";

let scriptPromise: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (window.google) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("failed to load Google sign-in"));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** The Google sign-in button (only rendered when a client id is configured). */
export function GoogleButton() {
  const { config, signInWithGoogle } = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const clientId = config?.googleClientId;
    if (!clientId || !ref.current) return;
    let cancelled = false;
    loadGis()
      .then(() => {
        if (cancelled || !window.google || !ref.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (resp) => {
            signInWithGoogle(resp.credential).catch(() => setErr("Sign-in failed. Try again."));
          },
        });
        window.google.accounts.id.renderButton(ref.current, {
          type: "standard",
          theme: "outline",
          size: "medium",
          text: "signin_with",
          shape: "pill",
        });
      })
      .catch(() => setErr("Google sign-in unavailable."));
    return () => {
      cancelled = true;
    };
  }, [config?.googleClientId, signInWithGoogle]);

  if (!config?.googleClientId) return null;
  return (
    <div className="signin-wrap">
      <div ref={ref} />
      {err && <span className="form-error">{err}</span>}
    </div>
  );
}

/** Compact identity chip shown in the nav when signed in. */
export function MeChip() {
  const { me, signOut } = useStore();
  if (!me) return null;
  return (
    <span className="me-chip">
      <Link to="/me" className="me-name">
        {me.displayName}
      </Link>
      <button
        className="btn btn-ghost"
        style={{ padding: "4px 8px" }}
        onClick={() => void signOut()}
      >
        Out
      </button>
    </span>
  );
}
