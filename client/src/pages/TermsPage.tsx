import { useStore } from "../store.js";

// Keep in sync with the contact on the Privacy page.
const CONTACT = "stephane.bottin@slatesource.com";

export function TermsPage() {
  const { config } = useStore();
  const sym = config?.currencySymbol ?? "$";
  return (
    <div className="narrow">
      <h1 className="page-title">Terms of Service</h1>
      <p className="page-sub">The short, honest version. Last updated July 2026.</p>

      <div className="prose panel">
        <p>
          By using The Neptunian Gaussian Auctions you agree to these terms. If you don't agree,
          please don't use the game.
        </p>

        <h2>What this is</h2>
        <p>
          A free daily game. You submit sealed guesses in an <strong>imaginary</strong> currency (
          {sym}). Nothing here has real monetary value: nothing is bought, sold, shipped, or paid
          out, and "bids" are guesses, not offers to buy anything. The lots are jokes.
        </p>

        <h2>Your account</h2>
        <p>
          Sign in with Google to compete. Keep to one account, and pick a display name that isn't
          impersonating someone, hateful, or obscene — we run a basic filter and may change or
          remove names that break this. You're responsible for what happens under your account.
        </p>

        <h2>Playing fair</h2>
        <p>
          Don't automate, script, or otherwise manipulate bids, scores, or the leaderboard, and
          don't try to break, overload, or reverse-engineer the service. We may remove bids, reset
          scores, or suspend accounts that abuse the game, at our discretion.
        </p>

        <h2>Availability</h2>
        <p>
          The game is provided <strong>as is</strong>, with no warranties of any kind. It's a hobby
          project — we may change, pause, or shut it down at any time, and we don't promise it will
          always be available or bug-free.
        </p>

        <h2>Liability</h2>
        <p>
          To the fullest extent allowed by law, we aren't liable for any damages arising from your
          use of the game. Since the currency is imaginary and nothing is sold, there's nothing of
          monetary value at stake here anyway.
        </p>

        <h2>Changes</h2>
        <p>
          We may update these terms; we'll update the date at the top when we do. Continuing to play
          after a change means you accept the new terms.
        </p>

        <h2>Contact</h2>
        <p>
          Questions? Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </div>
    </div>
  );
}
