import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { UiState } from "@/store/uiSlice";
import type { WorkspaceState } from "@/store/workspaceSlice";
import type {
  AiStatusResponse,
  AuthResponse,
  GenerationRunResponse,
  ProjectResponse,
  UserSummary,
} from "@/types/api";

const TOKEN_COOKIE = "studiopulse_jwt_token";
const REFRESH_COOKIE = "studiopulse_refresh_token";
const THEME_COOKIE = "studiopulse_theme";
const SIDEBAR_COLLAPSED_COOKIE = "studiopulse_sidebar_collapsed";

function getBackendBaseUrl(): string {
  let raw = (
    process.env.BACKEND_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:8080"
  ).trim();
  while (raw.endsWith("/")) {
    raw = raw.slice(0, -1);
  }
  return raw;
}

const EMPTY_WORKSPACE: WorkspaceState = {
  user: null,
  channel: null,
  aiStatus: null,
  snapshot: null,
  runs: [],
  bootstrapped: false,
  loadingBootstrap: false,
  loadingSnapshot: false,
  connectingChannel: false,
  lastSnapshotFetchedAt: null,
  error: null,
};

async function fetchJson<T>(path: string, token?: string): Promise<{ ok: boolean; status: number; data: T | null }> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "GET",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (res.status === 204) {
      return { ok: true, status: 204, data: null };
    }
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

async function refreshTokenOnServer(refreshToken: string): Promise<string | null> {
  const baseUrl = getBackendBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const auth = (await res.json()) as AuthResponse;
    return auth?.token ?? null;
  } catch {
    return null;
  }
}

export interface ServerInitialState {
  ui: UiState;
  workspace: WorkspaceState;
  authenticated: boolean;
}

export const loadServerInitialState = cache(async (): Promise<ServerInitialState> => {
  const cookieStore = await cookies();
  const themeCookie = cookieStore.get(THEME_COOKIE)?.value;
  const collapsedCookie = cookieStore.get(SIDEBAR_COLLAPSED_COOKIE)?.value;

  const ui: UiState = {
    theme: themeCookie === "paper" ? "paper" : "dusk",
    sidebarCollapsed: collapsedCookie === "1",
    preferredTimeZone: "",
    hydrated: Boolean(themeCookie || collapsedCookie),
  };

  let accessToken = cookieStore.get(TOKEN_COOKIE)?.value ?? null;
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value ?? null;

  if (!accessToken && !refreshToken) {
    return { ui, workspace: EMPTY_WORKSPACE, authenticated: false };
  }

  let userRes = accessToken
    ? await fetchJson<UserSummary>("/api/auth/me", accessToken)
    : { ok: false, status: 401, data: null };

  if (!userRes.ok && userRes.status === 401 && refreshToken) {
    const refreshed = await refreshTokenOnServer(refreshToken);
    if (refreshed) {
      accessToken = refreshed;
      userRes = await fetchJson<UserSummary>("/api/auth/me", accessToken);
    }
  }

  if (!userRes.ok || !userRes.data || !accessToken) {
    return { ui, workspace: EMPTY_WORKSPACE, authenticated: false };
  }

  const [channelRes, aiStatusRes] = await Promise.all([
    fetchJson<ProjectResponse | null>("/api/channel", accessToken),
    fetchJson<AiStatusResponse>("/api/ai/status", accessToken),
  ]);

  const channel = channelRes.ok ? channelRes.data : null;
  const aiStatus = aiStatusRes.ok ? aiStatusRes.data : null;

  let runs: GenerationRunResponse[] = [];
  if (channel) {
    const runsRes = await fetchJson<GenerationRunResponse[]>(
      `/api/projects/${channel.id}/runs`,
      accessToken
    );
    if (runsRes.ok && Array.isArray(runsRes.data)) {
      runs = runsRes.data;
    }
  }

  const cachedSnapshot = runs.find((r) => r.channelSnapshot != null)?.channelSnapshot ?? null;

  return {
    ui,
    authenticated: true,
    workspace: {
      user: userRes.data,
      channel,
      aiStatus,
      snapshot: cachedSnapshot,
      runs,
      bootstrapped: true,
      loadingBootstrap: false,
      loadingSnapshot: false,
      connectingChannel: false,
      lastSnapshotFetchedAt: null,
      error: null,
    },
  };
});

export async function requireServerAuth(): Promise<ServerInitialState> {
  const state = await loadServerInitialState();
  if (!state.authenticated) {
    redirect("/login");
  }
  return state;
}
