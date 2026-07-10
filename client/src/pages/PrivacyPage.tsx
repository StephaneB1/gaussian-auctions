import { useStore } from "../store.js";

// Support contact shown on the policy pages and the Google consent screen.
// Change this if you route support somewhere other than the app domain.
const CONTACT = "stephane.bottin@slatesource.com";

export function PrivacyPage() {
  const { config } = useStore();
  const guestsBid = !config?.disableGuestBid;
  return (
    <div className="narrow">
      <h1 className="page-title">Privacy</h1>
      <p className="page-sub">
        What we collect, why, and what we deliberately don't. Last updated July 2026.
      </p>

      <div className="prose panel">
        <p>
          The Neptunian Gaussian Auctions is a free daily guessing game played in imaginary
          currency. We keep the data we hold to the minimum the game needs to work, and we don't
          sell it, rent it, or run ads against it.
        </p>

        <h2>What we collect</h2>
        <p>
          <strong>If you sign in with Google</strong>, Google gives us your account identifier, your
          name, and a link to your profile picture. We store these to create your account, show your
          display name, and attribute your bids, scores, and leaderboard standing. We never see or
          store your Google password.
        </p>
        <p>
          <strong>A session cookie.</strong> When you sign in we set one signed, httpOnly cookie so
          your browser stays logged in for about seven days. It's used only to keep you signed in —
          it is not an advertising or cross-site tracking cookie.
        </p>
        {guestsBid && (
          <p>
            <strong>If you play as a guest</strong>, we store a one-way scrambled (salted hash) of
            your IP address so each address gets one guest bid. We never store your raw IP address,
            and the hash can't be reversed back into it.
          </p>
        )}
        <p>
          <strong>Your gameplay.</strong> The bids you place, the scores they earn, and the display
          name you choose.
        </p>

        <h2>What we don't do</h2>
        <p>
          No advertising, no selling or sharing your data with data brokers, no third-party
          analytics or tracking pixels, and no real payments — the currency is imaginary and nothing
          is ever bought, sold, or shipped.
        </p>

        <h2>Who else is involved</h2>
        <p>
          We use <strong>Google</strong> to let you sign in; when you use the Google button, your
          use of it is also covered by Google's own privacy policy. We host the app and store data
          on <strong>Amazon Web Services</strong>. That's the whole list.
        </p>

        <h2>Keeping and deleting your data</h2>
        <p>
          We keep your account and gameplay while your account exists. Want it gone? Email us at{" "}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a> and we'll delete your account and its bids.
          Removing your account also removes you from future leaderboards.
        </p>

        <h2>Children</h2>
        <p>
          This is a game for a general audience and isn't directed at children under 13. If you
          believe a child has signed in, contact us and we'll remove the account.
        </p>

        <h2>Changes</h2>
        <p>
          If we change this policy we'll update the date at the top of this page. Continuing to play
          after a change means you're okay with the update.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about privacy? Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
      </div>
    </div>
  );
}
