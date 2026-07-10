import type { ReactNode } from "react";
import { Link, NavLink, type NavLinkRenderProps, useLocation } from "react-router-dom";
import { useStore } from "../store.js";
import { DevPanel } from "./DevPanel.js";
import { GoogleButton, MeChip } from "./SignIn.js";

export function Layout({ children }: { children: ReactNode }) {
  const { me, config } = useStore();
  const sym = config?.currencySymbol ?? "$";
  // The live sale, lot reveals, and standings are fitted to the viewport; other
  // pages scroll.
  const path = useLocation().pathname;
  const fit = path === "/" || path.startsWith("/lot/") || path === "/leaderboard";

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="site-header-inner">
          <NavLink to="/" className="brand">
            <span className="monogram">
              <svg
                className="monogram-icon"
                viewBox="0 0 24 24"
                width="21"
                height="21"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {/* Neptune's trident */}
                <path d="M12 3.2v17.6" />
                <path d="M8.6 20.8h6.8" />
                <path d="M9 14.2h6" />
                <path d="M12 10.4c-3.8 0-5.4-2.2-5.4-6" />
                <path d="M12 10.4c3.8 0 5.4-2.2 5.4-6" />
                <path d="M6.6 4.4 5.3 6M6.6 4.4 7.9 6" />
                <path d="M17.4 4.4 16.1 6M17.4 4.4 18.7 6" />
                <path d="M12 3.2 10.7 4.9M12 3.2 13.3 4.9" />
              </svg>
            </span>
            <span className="brand-text">
              The <span className="neptune">Neptunian</span> Gaussian Auctions
              <span className="brand-sub">Est. next Tuesday · Lot of the Day</span>
            </span>
          </NavLink>
          <nav className="nav">
            <NavLink
              to="/"
              end
              className={({ isActive }: NavLinkRenderProps) => (isActive ? "active" : "")}
            >
              Today's Sale
            </NavLink>
            <NavLink
              to="/history"
              title="Past Lots"
              aria-label="Past Lots"
              className={({ isActive }: NavLinkRenderProps) =>
                isActive ? "nav-icon active" : "nav-icon"
              }
            >
              <PastLotsIcon />
              <span className="nav-label">Past Lots</span>
            </NavLink>
            <NavLink
              to="/leaderboard"
              title="Standings"
              aria-label="Standings"
              className={({ isActive }: NavLinkRenderProps) =>
                isActive ? "nav-icon active" : "nav-icon"
              }
            >
              <StandingsIcon />
              <span className="nav-label">Standings</span>
            </NavLink>
            <NavLink
              to="/about"
              title="How Bidding Works"
              aria-label="How Bidding Works"
              className={({ isActive }: NavLinkRenderProps) =>
                isActive ? "nav-icon active" : "nav-icon"
              }
            >
              <HowItWorksIcon />
              <span className="nav-label">How Bidding Works</span>
            </NavLink>
            {me ? <MeChip /> : <GoogleButton />}
          </nav>
        </div>
      </header>

      <main className={fit ? "fit" : undefined}>
        <div className="container">{children}</div>
      </main>

      <footer className="site-footer">
        <div className="container">
          <p className="foot-line">
            The Neptunian Gaussian Auctions · imaginary currency ({sym}) · the crowd price is the{" "}
            <em>median</em>
          </p>
          <p className="foot-links">
            <Link to="/about">How Bidding Works</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
          </p>
        </div>
      </footer>

      <a className="corner-badge" href={config?.slateUrl ?? "#"} target="_blank" rel="noreferrer">
        <span className="dot">●</span> Built by Steph
      </a>

      {import.meta.env.DEV && <DevPanel />}
    </div>
  );
}

const iconProps = {
  className: "nav-ico",
  viewBox: "0 0 24 24",
  width: 19,
  height: 19,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/** Past Lots — a clock turned back, for the archive of settled sales. */
function PastLotsIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
      <path d="M5.4 3.6v3.5h3.5" />
      <path d="M12 7.6V12l3 1.8" />
    </svg>
  );
}

/** Standings — a winner's trophy. */
function StandingsIcon() {
  return (
    <svg {...iconProps}>
      <path d="M7 4.5h10v3.5a5 5 0 0 1-10 0z" />
      <path d="M7 5.5H4.3v1.8a3 3 0 0 0 2.9 3" />
      <path d="M17 5.5h2.7v1.8a3 3 0 0 1-2.9 3" />
      <path d="M12 13v3.5" />
      <path d="M8.7 19.5h6.6l-.9-3H9.6z" />
    </svg>
  );
}

/** How Bidding Works — a question mark in a circle. */
function HowItWorksIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.4a2.4 2.4 0 1 1 3.3 2.2c-.8.35-1 .8-1 1.6" />
      <path d="M12 16.4h.01" />
    </svg>
  );
}
