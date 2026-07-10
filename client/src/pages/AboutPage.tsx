import { useStore } from "../store.js";

export function AboutPage() {
  const { config } = useStore();
  const sym = config?.currencySymbol ?? "$";
  const guestsBid = !config?.disableGuestBid;
  return (
    <div className="narrow">
      <h1 className="page-title">How it works</h1>
      <p className="page-sub">
        The short version: guess what the crowd thinks, not what it's worth.
      </p>

      <div className="prose panel">
        <p>
          Every day at noon UTC, one absurd lot goes up for auction. You submit a{" "}
          <strong>sealed bid</strong>, which is a number you keep to yourself. You can change it as
          many times as you like until the gavel falls.
        </p>

        <h2>The crowd price is the median</h2>
        <p>
          When the auction closes, we look at every bid and find the <strong>median</strong>, which
          is the middle value. That's the crowd price. We use the median instead of the average on
          purpose. One person bidding {sym}9,000,000 for a jar of fog should not get to move the
          price for everyone else.
        </p>

        <h2>Scoring</h2>
        <p>
          Your score is how close you landed to the crowd price. Get it exactly right and you earn{" "}
          <strong>100 points</strong>. Miss by ten times in either direction and you get{" "}
          <strong>0</strong>. The three closest bids earn a bonus (+50, +25, +10), and ties go to
          whoever bid first. Every signed-in bid earns at least one point just for showing up.
        </p>

        <h2>{guestsBid ? "Guests welcome, guests excluded" : "Guests welcome"}</h2>
        {guestsBid ? (
          <p>
            You can bid without signing in. It's fun and we won't stop you. But guest bids don't
            count toward the crowd price, the points, or the leaderboard. You get one bid per guest,
            and we only ever store a scrambled version of your address, never the address itself.
            Sign in with Google if you want your bids to count.
          </p>
        ) : (
          <p>
            You can play without signing in. Your guess is saved on this device only and never
            reaches our servers, so it can't count toward the crowd price, the points, or the
            leaderboard. You still get to see how close you landed once the lot closes. Sign in with
            Google if you want your bids to count and to climb the standings.
          </p>
        )}

        <h2>The fine print</h2>
        <p>
          The currency ({sym}) is imaginary. Nothing is ever shipped. The herons did not agree to be
          auctioned and are talking to their lawyers.
        </p>
      </div>
    </div>
  );
}
