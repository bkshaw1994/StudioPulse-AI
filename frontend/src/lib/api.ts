import {
  AiStatusResponse,
  ApiKeyStatusResponse,
  AuthResponse,
  ChannelSnapshotDto,
  ChannelVideoDto,
  DashboardStatsResponse,
  GenerationRunResponse,
  LiveYoutubeVideoResponse,
  ModifierType,
  OauthUrlResponse,
  ProjectResponse,
  SectionType,
  SourceType,
  ThumbnailRecommendationResponse,
  GeneratedThumbnailImageResponse,
  UpdateYoutubeVideoResponse,
  UserSummary,
  YoutubeConnectionStatusResponse,
} from "@/types/api";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") || "http://localhost:8080";

const TOKEN_STORAGE_KEY = "studiopulse_jwt_token";

export class ApiError extends Error {
  status: number;
  title: string;
  fieldErrors?: Record<string, string>;

  constructor(
    status: number,
    title: string,
    message: string,
    fieldErrors?: Record<string, string>
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.title = title;
    this.fieldErrors = fieldErrors;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

function handleUnauthorizedIfNeeded(status: number, authenticated: boolean): void {
  if (status === 401 && authenticated && typeof window !== "undefined") {
    setStoredToken(null);
    if (!window.location.pathname.startsWith("/login") && !window.location.pathname.startsWith("/register")) {
      window.location.href = "/login";
    }
  }
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const body = await response.json();
    const title = body.title || `HTTP ${response.status}`;
    const detail = body.detail || body.message || response.statusText || "Request failed";
    const fieldErrors =
      body.errors && typeof body.errors === "object"
        ? (body.errors as Record<string, string>)
        : undefined;
    const message = fieldErrors
      ? `${detail}: ${Object.entries(fieldErrors)
          .map(([k, v]) => `${k} (${v})`)
          .join(", ")}`
      : detail;
    return new ApiError(response.status, title, message, fieldErrors);
  } catch {
    return new ApiError(
      response.status,
      `HTTP ${response.status}`,
      response.statusText || "Unexpected server error"
    );
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  authenticated = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (authenticated) {
    const token = getStoredToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    handleUnauthorizedIfNeeded(response.status, authenticated);
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const api = {
  health: () =>
    request<{ status: string; service: string; timestamp: string }>(
      "/api/health",
      { method: "GET" },
      false
    ),

  register: (payload: { fullName?: string; email: string; password: string }) =>
    request<AuthResponse>(
      "/api/auth/register",
      { method: "POST", body: JSON.stringify(payload) },
      false
    ),

  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>(
      "/api/auth/login",
      { method: "POST", body: JSON.stringify(payload) },
      false
    ),

  me: () => request<UserSummary>("/api/auth/me", { method: "GET" }),

  getMyChannel: async (): Promise<ProjectResponse | null> => {
    const token = getStoredToken();
    const headers = new Headers();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(`${API_BASE_URL}/api/channel`, { method: "GET", headers });
    if (response.status === 204) return null;
    if (!response.ok) {
      handleUnauthorizedIfNeeded(response.status, true);
      throw await parseErrorResponse(response);
    }
    return (await response.json()) as ProjectResponse;
  },

  connectMyChannel: (payload: {
    channelUrl: string;
    notes?: string;
    tone?: string;
    audience?: string;
  }) =>
    request<ProjectResponse>("/api/channel", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  getChannelVideo: (videoId: string) =>
    request<ChannelVideoDto>(`/api/channel/videos/${encodeURIComponent(videoId)}`, {
      method: "GET",
    }),

  getApiKeyStatus: () =>
    request<ApiKeyStatusResponse>("/api/settings/api-key", { method: "GET" }),

  saveApiKey: (apiKey: string) =>
    request<ApiKeyStatusResponse>("/api/settings/api-key", {
      method: "PUT",
      body: JSON.stringify({ apiKey }),
    }),

  deleteApiKey: () =>
    request<ApiKeyStatusResponse>("/api/settings/api-key", { method: "DELETE" }),

  listProjects: () => request<ProjectResponse[]>("/api/projects", { method: "GET" }),

  getProject: (projectId: string) =>
    request<ProjectResponse>(`/api/projects/${projectId}`, { method: "GET" }),

  getDashboardStats: () =>
    request<DashboardStatsResponse>("/api/projects/stats", { method: "GET" }),

  createProject: (payload: {
    title: string;
    description?: string;
    sourceType?: SourceType;
    youtubeUrl?: string;
    defaultTone?: string;
    defaultAudience?: string;
  }) =>
    request<ProjectResponse>("/api/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateProject: (
    projectId: string,
    payload: {
      title: string;
      description?: string;
      sourceType?: SourceType;
      youtubeUrl?: string;
      defaultTone?: string;
      defaultAudience?: string;
    }
  ) =>
    request<ProjectResponse>(`/api/projects/${projectId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteProject: (projectId: string) =>
    request<void>(`/api/projects/${projectId}`, { method: "DELETE" }),

  listProjectRuns: (projectId: string) =>
    request<GenerationRunResponse[]>(`/api/projects/${projectId}/runs`, {
      method: "GET",
    }),

  getChannelAnalytics: (projectId: string, channelUrl?: string) => {
    const query = channelUrl ? `?channelUrl=${encodeURIComponent(channelUrl)}` : "";
    return request<ChannelSnapshotDto>(`/api/projects/${projectId}/channel-analytics${query}`, {
      method: "GET",
    });
  },

  getAiStatus: () =>
    request<AiStatusResponse>("/api/ai/models", { method: "GET" }),

  generate: (payload: {
    projectId: string;
    mode: SourceType;
    rawContent?: string;
    youtubeUrl?: string;
    tone?: string;
    model?: string;
  }) =>
    request<GenerationRunResponse>("/api/ai/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  generateWithMedia: (payload: {
    projectId: string;
    youtubeUrl?: string;
    rawContent?: string;
    tone?: string;
    model?: string;
    mediaClip: File;
  }) => {
    const form = new FormData();
    form.append("projectId", payload.projectId);
    if (payload.youtubeUrl) form.append("youtubeUrl", payload.youtubeUrl);
    if (payload.rawContent) form.append("rawContent", payload.rawContent);
    if (payload.tone) form.append("tone", payload.tone);
    if (payload.model) form.append("model", payload.model);
    form.append("mediaClip", payload.mediaClip);

    return request<GenerationRunResponse>("/api/ai/generate-media", {
      method: "POST",
      body: form,
    });
  },

  critiqueThumbnail: (payload: {
    projectId: string;
    image: File;
    titleCandidates: string[];
    tone?: string;
    model?: string;
  }) => {
    const form = new FormData();
    form.append("projectId", payload.projectId);
    form.append("image", payload.image);
    for (const title of payload.titleCandidates) {
      if (title.trim()) {
        form.append("titleCandidates", title.trim());
      }
    }
    if (payload.tone) form.append("tone", payload.tone);
    if (payload.model) form.append("model", payload.model);

    return request<GenerationRunResponse>("/api/ai/thumbnail-critique", {
      method: "POST",
      body: form,
    });
  },

  regenerateSection: (
    runId: string,
    payload: { section: SectionType; modifier: ModifierType }
  ) =>
    request<GenerationRunResponse>(`/api/ai/runs/${runId}/regenerate-section`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteRun: (runId: string) =>
    request<void>(`/api/ai/runs/${runId}`, { method: "DELETE" }),

  streamGenerate: async (
    payload: {
      projectId: string;
      mode: SourceType;
      rawContent?: string;
      youtubeUrl?: string;
      tone?: string;
      model?: string;
    },
    handlers: {
      onStage: (stage: string) => void;
      onDone: (run: GenerationRunResponse, cacheHit: boolean) => void;
      onError: (message: string) => void;
      signal?: AbortSignal;
    }
  ): Promise<void> => {
    const token = getStoredToken();
    const response = await fetch(`${API_BASE_URL}/api/ai/generate/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
      signal: handlers.signal,
    });

    if (!response.ok) {
      handleUnauthorizedIfNeeded(response.status, true);
      throw await parseErrorResponse(response);
    }

    if (!response.body) {
      throw new Error("Streaming response body was empty");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let terminalHandled = false;

    const processFrame = (rawFrame: string) => {
      const lines = rawFrame.split(/\r?\n/);
      let eventName = "message";
      const dataLines: string[] = [];

      for (const line of lines) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) return;
      const payloadStr = dataLines.join("\n");

      try {
        const parsed = JSON.parse(payloadStr);
        if (eventName === "stage") {
          handlers.onStage(parsed.stage ?? String(parsed));
        } else if (eventName === "done") {
          terminalHandled = true;
          if (parsed && parsed.run) {
            handlers.onDone(parsed.run as GenerationRunResponse, Boolean(parsed.cacheHit));
          } else {
            handlers.onError("AI completed without returning a run payload.");
          }
        } else if (eventName === "error") {
          terminalHandled = true;
          handlers.onError(parsed.message || "Streaming pipeline error");
        }
      } catch {
        if (eventName === "stage") {
          handlers.onStage(payloadStr);
        } else if (eventName === "done") {
          terminalHandled = true;
          handlers.onError("Failed to parse generated AI response payload.");
        } else if (eventName === "error") {
          terminalHandled = true;
          handlers.onError(payloadStr);
        }
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        if (frame.trim()) {
          processFrame(frame);
        }
      }
    }

    if (buffer.trim()) {
      processFrame(buffer);
    }

    if (!terminalHandled) {
      handlers.onError("Generation stream ended before results arrived. Please check run history or try again.");
    }
  },

  getYoutubePublishStatus: () =>
    request<YoutubeConnectionStatusResponse>("/api/youtube/status", {
      method: "GET",
    }),

  saveYoutubeOauthCredentials: (payload: { clientId: string; clientSecret: string }) =>
    request<YoutubeConnectionStatusResponse>("/api/youtube/oauth/credentials", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  getYoutubeOauthAuthorizeUrl: () =>
    request<OauthUrlResponse>("/api/youtube/oauth/authorize-url", {
      method: "POST",
    }),

  disconnectYoutubeOauth: () =>
    request<YoutubeConnectionStatusResponse>("/api/youtube/oauth", {
      method: "DELETE",
    }),

  getLiveYoutubeVideo: (videoId: string) =>
    request<LiveYoutubeVideoResponse>(`/api/youtube/videos/${encodeURIComponent(videoId)}/live`, {
      method: "GET",
    }),

  updateYoutubeVideo: (
    videoId: string,
    payload: { title: string; description: string; tags: string[]; categoryId?: string }
  ) =>
    request<UpdateYoutubeVideoResponse>(`/api/youtube/videos/${encodeURIComponent(videoId)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  recommendThumbnails: (payload: {
    projectId?: string;
    videoId: string;
    customFocus?: string;
    tone?: string;
    model?: string;
  }) =>
    request<ThumbnailRecommendationResponse>("/api/thumbnails/recommend", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  generateThumbnailImage: (payload: {
    videoId: string;
    videoTitle?: string;
    prompt: string;
    overlayText?: string;
    badgeText?: string;
    accentColorHex?: string;
    useCurrentThumbnailReference?: boolean;
  }) =>
    request<GeneratedThumbnailImageResponse>("/api/thumbnails/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
