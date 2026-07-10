import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout.js";
import { AboutPage } from "./pages/AboutPage.js";
import { HistoryPage } from "./pages/HistoryPage.js";
import { LeaderboardPage } from "./pages/LeaderboardPage.js";
import { LotPage } from "./pages/LotPage.js";
import { PrivacyPage } from "./pages/PrivacyPage.js";
import { ProfilePage } from "./pages/ProfilePage.js";
import { TermsPage } from "./pages/TermsPage.js";
import { TodayPage } from "./pages/TodayPage.js";

export function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<TodayPage />} />
        <Route path="/lot/:date" element={<LotPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/me" element={<ProfilePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="*" element={<div className="empty">Lot not found.</div>} />
      </Routes>
    </Layout>
  );
}
