import type {
  CurrentAuctionResponse,
  HistoryResponse,
  LeaderboardResponse,
  LotResponse,
  MeResponse,
  PublicConfigResponse,
} from "@nga/shared";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new ApiError(res.status, (data as { error?: string }).error ?? `HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  config: () => req<PublicConfigResponse>("/api/config"),
  me: () => req<MeResponse>("/api/me"),
  setName: (displayName: string) =>
    req<MeResponse>("/api/me", { method: "POST", body: JSON.stringify({ displayName }) }),
  googleLogin: (credential: string) =>
    req<MeResponse>("/api/auth/google", { method: "POST", body: JSON.stringify({ credential }) }),
  logout: () => req<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  current: () => req<CurrentAuctionResponse>("/api/auction/current"),
  bid: (amount: number) =>
    req<CurrentAuctionResponse>("/api/auction/current/bid", {
      method: "POST",
      body: JSON.stringify({ amount }),
    }),
  lot: (date: string) => req<LotResponse>(`/api/auction/${date}`),
  history: (cursor?: string | null) =>
    req<HistoryResponse>(
      `/api/auction/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  leaderboard: (period: string) =>
    req<LeaderboardResponse>(`/api/leaderboard?period=${encodeURIComponent(period)}`),
};
