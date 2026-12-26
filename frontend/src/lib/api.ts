import type {
  AiJobStatusResponse,
  AiStatusResponse,
  ApiKeyStatusResponse,
  AuthResponse,
  ChannelSnapshotDto,
  ChannelVideoDto,
  DashboardStatsResponse,
  GeneratedThumbnailImageResponse,
  GenerationRunResponse,
  HistoryEventResponse,
  InstagramConnectionStatusResponse,
  InstagramOverviewResponse,
  LiveYoutubeVideoResponse,
  ModifierType,
  OauthUrlResponse,
  PostProgressResponse,
  ProjectResponse,
  QueuedShortResponse,
  SectionType,
  ShortCutMode,
  SourceType,
  SyncNewLongUploadsResponse,
  ThumbnailRecommendationResponse,
  ThumbnailUploadResponse,
  UpdateYoutubeVideoResponse,
  UploadedInstagramReelResult,
  UserSummary,
  VideoRevisionResponse,
  YoutubeAutoReplyPreviewResponse,
  YoutubeAutoReplyScanResultResponse,
  YoutubeAutoReplySettingsResponse,
  YoutubeConnectionStatusResponse,
  YoutubeRecentCommentItem,
} from "../types/api";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") || "http://localhost:8080";

const TOKEN_STORAGE_KEY = "studiopulse_jwt_token";
const REFRESH_TOKEN_STORAGE_KEY = "studiopulse_refresh_token";
const LOGOUT_SYNC_KEY = "studiopulse_logout_sync";

function writeClientCookie(name: string, value: string | null, maxAgeSeconds = 900): void {
  if (typeof document === "undefined") return;
  const secureAttr = typeof window !== "undefined" && window.location?.protocol === "https:" ? "; Secure" : "";
  if (value) {
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureAttr}`;
  } else {
    document.cookie = `${name}=; Path=/; SameSite=Lax; Max-Age=0${secureAttr}`;
  }
}

function readClientCookie(name: string): string | null {
  if (typeof document === "undefined" || !document.cookie) return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

let refreshInFlight: Promise<string | null> | null = null;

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
  return window.localStorage.getItem(TOKEN_STORAGE_KEY) ?? readClientCookie(TOKEN_STORAGE_KEY);
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return (
    window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY) ??
    readClientCookie(REFRESH_TOKEN_STORAGE_KEY)
  );
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    writeClientCookie(TOKEN_STORAGE_KEY, token, 900);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    writeClientCookie(TOKEN_STORAGE_KEY, null);
    writeClientCookie(REFRESH_TOKEN_STORAGE_KEY, null);
  }
}

export function storeAuthSession(auth: AuthResponse): void {
  if (typeof window === "undefined") return;
  const tokenMaxAge = auth.expiresInMs ? Math.max(60, Math.floor(auth.expiresInMs / 1000)) : 900;
  const refreshMaxAge = auth.refreshExpiresInMs
    ? Math.max(60, Math.floor(auth.refreshExpiresInMs / 1000))
    : 604800;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, auth.token);
  writeClientCookie(TOKEN_STORAGE_KEY, auth.token, tokenMaxAge);
  if (auth.refreshToken) {
    window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, auth.refreshToken);
    writeClientCookie(REFRESH_TOKEN_STORAGE_KEY, auth.refreshToken, refreshMaxAge);
  }
}

export function clearAuthSession(broadcast = true): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  writeClientCookie(TOKEN_STORAGE_KEY, null);
  writeClientCookie(REFRESH_TOKEN_STORAGE_KEY, null);
  if (broadcast) {
    try {
      window.localStorage.setItem(LOGOUT_SYNC_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota errors
    }
  }
}

function redirectToLogin(reason?: "idle" | "session_expired"): void {
  if (typeof window === "undefined") return;
  if (!window.location.pathname.startsWith("/login") && !window.location.pathname.startsWith("/register")) {
    window.location.href = reason ? `/login?reason=${reason}` : "/login";
  }
}

async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (refreshInFlight) {
    return refreshInFlight;
  }

  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) {
    return null;
  }

  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) {
        return null;
      }
      const auth = (await response.json()) as AuthResponse;
      if (!auth?.token) {
        return null;
      }
      storeAuthSession(auth);
      return auth.token;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function fetchWithAuth(
  url: string,
  options: RequestInit,
  authenticated: boolean
): Promise<Response> {
  const buildHeaders = (overrideToken?: string) => {
    const headers = new Headers(options.headers);
    if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    if (authenticated) {
      const token = overrideToken ?? getStoredToken();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }
    return headers;
  };

  let response = await fetch(url, { ...options, headers: buildHeaders() });
  if (response.status === 401 && authenticated) {
    const freshToken = await refreshAccessToken();
    if (freshToken) {
      response = await fetch(url, { ...options, headers: buildHeaders(freshToken) });
    } else {
      clearAuthSession();
      redirectToLogin("session_expired");
    }
  }
  return response;
}

async function postFormWithUploadProgress(
  url: string,
  form: FormData,
  onProgress: (loaded: number, total: number) => void
): Promise<Response> {
  const send = (token?: string): Promise<Response> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url);

      const accessToken = token ?? getStoredToken();
      if (accessToken) {
        xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
      }

      xhr.upload.addEventListener("progress", (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(event.loaded, event.total);
        }
      });
      xhr.addEventListener("load", () => {
        if (xhr.status === 0) {
          reject(new Error("Clip upload failed before the server responded."));
          return;
        }
        const headers = new Headers();
        const contentType = xhr.getResponseHeader("Content-Type");
        if (contentType) {
          headers.set("Content-Type", contentType);
        }
        resolve(
          new Response(xhr.responseText, {
            status: xhr.status,
            statusText: xhr.statusText,
            headers,
          })
        );
      });
      xhr.addEventListener("error", () => reject(new Error("Network error while uploading the clip.")));
      xhr.addEventListener("abort", () => reject(new Error("Clip upload was cancelled.")));
      xhr.send(form);
    });

  let response = await send();
  if (response.status === 401) {
    const freshToken = await refreshAccessToken();
    if (freshToken) {
      response = await send(freshToken);
    } else {
      clearAuthSession();
      redirectToLogin("session_expired");
    }
  }
  return response;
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
  const response = await fetchWithAuth(`${API_BASE_URL}${path}`, options, authenticated);

  if (!response.ok) {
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

  register: (payload: {
    fullName?: string;
    email: string;
    password: string;
    youtubeChannelUrl?: string;
    googleOauthToken?: string;
    googleOauthClientId?: string;
    googleOauthClientSecret?: string;
  }) =>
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

  refreshSession: async (): Promise<boolean> => {
    const token = await refreshAccessToken();
    return Boolean(token);
  },

  logout: async (): Promise<void> => {
    const refreshToken = getStoredRefreshToken();
    clearAuthSession();
    if (!refreshToken) return;
    try {
      await fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
        keepalive: true,
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // Best-effort server revocation
    }
  },

  me: () => request<UserSummary>("/api/auth/me", { method: "GET" }),

  completeOnboarding: () =>
    request<UserSummary>("/api/auth/onboarding/complete", { method: "POST" }),

  getMyChannel: async (): Promise<ProjectResponse | null> => {
    const response = await fetchWithAuth(`${API_BASE_URL}/api/channel`, { method: "GET" }, true);
    if (response.status === 204) return null;
    if (!response.ok) {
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

  listHistoryEvents: () => request<HistoryEventResponse[]>("/api/history", { method: "GET" }),

  getProject: (projectId: string) =>
    request<ProjectResponse>(`/api/projects/${encodeURIComponent(projectId)}`, { method: "GET" }),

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
    request<ProjectResponse>(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteProject: (projectId: string) =>
    request<void>(`/api/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" }),

  listProjectRuns: (projectId: string) =>
    request<GenerationRunResponse[]>(`/api/projects/${encodeURIComponent(projectId)}/runs`, {
      method: "GET",
    }),

  getChannelAnalytics: (projectId: string, channelUrl?: string) => {
    const query = channelUrl ? `?channelUrl=${encodeURIComponent(channelUrl)}` : "";
    return request<ChannelSnapshotDto>(`/api/projects/${encodeURIComponent(projectId)}/channel-analytics${query}`, {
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
    request<GenerationRunResponse>(`/api/ai/runs/${encodeURIComponent(runId)}/regenerate-section`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteRun: (runId: string) =>
    request<void>(`/api/ai/runs/${encodeURIComponent(runId)}`, { method: "DELETE" }),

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
    const response = await fetchWithAuth(
      `${API_BASE_URL}/api/ai/generate/stream`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify(payload),
        signal: handlers.signal,
      },
      true
    );

    if (!response.ok) {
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

  getYoutubeAutoReplySettings: () =>
    request<YoutubeAutoReplySettingsResponse>("/api/youtube/auto-reply", {
      method: "GET",
    }),

  saveYoutubeAutoReplySettings: (payload: { enabled: boolean; instructions: string }) =>
    request<YoutubeAutoReplySettingsResponse>("/api/youtube/auto-reply", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  listYoutubeAutoReplyComments: () =>
    request<YoutubeRecentCommentItem[]>("/api/youtube/auto-reply/comments", {
      method: "GET",
    }),

  scanYoutubeAutoReplyNow: () =>
    request<YoutubeAutoReplyScanResultResponse>("/api/youtube/auto-reply/scan", {
      method: "POST",
    }),

  previewYoutubeAutoReply: (payload: {
    commentText: string;
    videoTitle?: string;
    instructions?: string;
  }) =>
    request<YoutubeAutoReplyPreviewResponse>("/api/youtube/auto-reply/preview", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  postYoutubeAutoReplyManual: (payload: { commentId: string; replyText: string }) =>
    request<void>("/api/youtube/auto-reply/reply", {
      method: "POST",
      body: JSON.stringify(payload),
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

  connectYoutubeOauthToken: (payload: {
    oauthToken: string;
    clientId?: string;
    clientSecret?: string;
  }) =>
    request<YoutubeConnectionStatusResponse>("/api/youtube/oauth/token", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  disconnectYoutubeOauth: () =>
    request<YoutubeConnectionStatusResponse>("/api/youtube/oauth", {
      method: "DELETE",
    }),

  getInstagramStatus: () =>
    request<InstagramConnectionStatusResponse>("/api/instagram/status", {
      method: "GET",
    }),

  getInstagramOverview: () =>
    request<InstagramOverviewResponse>("/api/instagram/overview", {
      method: "GET",
    }),

  saveInstagramCredentials: (payload: {
    appId: string;
    appSecret: string;
    configId?: string;
    redirectUri?: string;
  }) =>
    request<InstagramConnectionStatusResponse>("/api/instagram/oauth/credentials", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  getInstagramAuthorizeUrl: () =>
    request<OauthUrlResponse>("/api/instagram/oauth/authorize-url", {
      method: "POST",
    }),

  connectInstagramWithToken: (payload: {
    accessToken: string;
    igUserId?: string;
    username?: string;
  }) =>
    request<InstagramConnectionStatusResponse>("/api/instagram/oauth/token", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  disconnectInstagram: () =>
    request<InstagramConnectionStatusResponse>("/api/instagram/oauth", {
      method: "DELETE",
    }),

  publishYoutubeShortToInstagram: async (payload: {
    videoId: string;
    title?: string;
    youtubeUrl?: string;
    description?: string;
    caption?: string;
    videoFile?: File | null;
  }): Promise<UploadedInstagramReelResult> => {
    if (payload.videoFile) {
      const form = new FormData();
      form.append("videoId", payload.videoId);
      if (payload.title) form.append("title", payload.title);
      if (payload.youtubeUrl) form.append("youtubeUrl", payload.youtubeUrl);
      if (payload.description) form.append("description", payload.description);
      if (payload.caption) form.append("caption", payload.caption);
      form.append("videoFile", payload.videoFile);
      const response = await fetchWithAuth(
        `${API_BASE_URL}/api/instagram/publish-youtube-short`,
        { method: "POST", body: form },
        true
      );
      if (!response.ok) {
        throw await parseErrorResponse(response);
      }
      return (await response.json()) as UploadedInstagramReelResult;
    }
    return request<UploadedInstagramReelResult>("/api/instagram/publish-youtube-short", {
      method: "POST",
      body: JSON.stringify({
        videoId: payload.videoId,
        title: payload.title,
        youtubeUrl: payload.youtubeUrl,
        description: payload.description,
        caption: payload.caption,
      }),
    });
  },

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

  uploadYoutubeThumbnail: (videoId: string, imageDataUrl: string) =>
    request<ThumbnailUploadResponse>(`/api/youtube/videos/${encodeURIComponent(videoId)}/thumbnail`, {
      method: "POST",
      body: JSON.stringify({ imageDataUrl }),
    }),

  rollbackYoutubeRevision: (videoId: string, revisionId: string) =>
    request<UpdateYoutubeVideoResponse>(
      `/api/youtube/videos/${encodeURIComponent(videoId)}/rollback/${encodeURIComponent(revisionId)}`,
      { method: "POST" }
    ),

  listYoutubeRevisions: () =>
    request<VideoRevisionResponse[]>("/api/youtube/revisions", {
      method: "GET",
    }),

  refreshYoutubeRevisionImpact: (revisionId: string) =>
    request<VideoRevisionResponse>(
      `/api/youtube/revisions/${encodeURIComponent(revisionId)}/refresh-impact`,
      { method: "POST" }
    ),

  startAsyncGeneration: (payload: {
    projectId: string;
    mode: SourceType;
    rawContent?: string;
    youtubeUrl?: string;
    tone?: string;
    model?: string;
  }) =>
    request<AiJobStatusResponse>("/api/ai/generate/async", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getAsyncJobStatus: (jobId: string) =>
    request<AiJobStatusResponse>(`/api/ai/jobs/${encodeURIComponent(jobId)}`, {
      method: "GET",
    }),

  recommendThumbnails: (payload: {
    projectId?: string;
    videoId: string;
    customFocus?: string;
    tone?: string;
    model?: string;
    videoContext?: Pick<ChannelVideoDto, "title" | "views" | "descriptionSnippet" | "shortVideo">;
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

  listQueuedShorts: () =>
    request<QueuedShortResponse[]>("/api/shorts-queue", { method: "GET" }),

  createShortFromLongVideo: (payload: {
    sourceVideoId: string;
    sourceVideoTitle?: string;
    sourceThumbnailUrl?: string;
    sourceDurationSeconds?: number;
    tone?: string;
    scheduledForIso?: string;
    autoCreated?: boolean;
    regenerate?: boolean;
    cutMode?: ShortCutMode;
    editStyle?: string;
  }) =>
    request<QueuedShortResponse>("/api/shorts-queue/from-video", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  syncNewLongUploads: (payload: {
    videos: Array<{
      videoId: string;
      title?: string;
      thumbnailUrl?: string;
      durationSeconds?: number;
    }>;
    tone?: string;
    scheduledForIso?: string;
    cutMode?: ShortCutMode;
  }) =>
    request<SyncNewLongUploadsResponse>("/api/shorts-queue/sync-uploads", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateQueuedShort: (
    shortId: string,
    payload: {
      shortTitle?: string;
      hookLine?: string;
      clipTimeRange?: string;
      onScreenText?: string;
      verticalCropNotes?: string;
      shortsCaption?: string;
      hashtagsCsv?: string;
      status?: string;
      scheduledForIso?: string;
      cutMode?: ShortCutMode;
      editStyle?: string;
    }
  ) =>
    request<QueuedShortResponse>(`/api/shorts-queue/${encodeURIComponent(shortId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  enhanceQueuedShort: (
    shortId: string,
    payload: {
      editStyle?: string;
      regenerateWithAi?: boolean;
      customDirection?: string;
    } = {}
  ) =>
    request<QueuedShortResponse>(
      `/api/shorts-queue/${encodeURIComponent(shortId)}/ai-enhance`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  enhanceAllQueuedShorts: (
    payload: {
      editStyle?: string;
      regenerateWithAi?: boolean;
      customDirection?: string;
    } = {}
  ) =>
    request<import("../types/api").BatchEnhanceShortsResponse>(
      "/api/shorts-queue/ai-enhance-all",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  deleteQueuedShort: (shortId: string) =>
    request<void>(`/api/shorts-queue/${encodeURIComponent(shortId)}`, {
      method: "DELETE",
    }),

  postQueuedShortNow: async (
    shortId: string,
    options: {
      videoFile?: File | null;
      useAutoCut?: boolean;
      privacyStatus?: "public" | "unlisted" | "private";
      onUploadProgress?: (loaded: number, total: number) => void;
    } = {}
  ): Promise<QueuedShortResponse> => {
    const form = new FormData();
    form.append("privacyStatus", options.privacyStatus ?? "public");
    form.append("useAutoCut", options.useAutoCut ? "true" : "false");
    if (options.videoFile) {
      form.append("videoFile", options.videoFile);
    }
    const url = `${API_BASE_URL}/api/shorts-queue/${encodeURIComponent(shortId)}/post-now`;
    const response = options.onUploadProgress
      ? await postFormWithUploadProgress(url, form, options.onUploadProgress)
      : await fetchWithAuth(url, { method: "POST", body: form }, true);
    if (!response.ok) {
      throw await parseErrorResponse(response);
    }
    return (await response.json()) as QueuedShortResponse;
  },

  postQueuedShortToInstagram: async (
    shortId: string,
    options: {
      videoFile?: File | null;
      useAutoCut?: boolean;
      onUploadProgress?: (loaded: number, total: number) => void;
    } = {}
  ): Promise<QueuedShortResponse> => {
    const form = new FormData();
    form.append("useAutoCut", options.useAutoCut ? "true" : "false");
    if (options.videoFile) {
      form.append("videoFile", options.videoFile);
    }
    const url = `${API_BASE_URL}/api/shorts-queue/${encodeURIComponent(shortId)}/post-instagram`;
    const response = options.onUploadProgress
      ? await postFormWithUploadProgress(url, form, options.onUploadProgress)
      : await fetchWithAuth(url, { method: "POST", body: form }, true);
    if (!response.ok) {
      throw await parseErrorResponse(response);
    }
    return (await response.json()) as QueuedShortResponse;
  },

  getQueuedShortPostProgress: (shortId: string) =>
    request<PostProgressResponse>(
      `/api/shorts-queue/${encodeURIComponent(shortId)}/post-progress`,
      { method: "GET" }
    ),

  cutQueuedShortNow: async (
    shortId: string,
    sourceFile?: File | null,
    preserveOriginalFormat = false
  ): Promise<QueuedShortResponse> => {
    const query = preserveOriginalFormat ? "?preserveOriginalFormat=true" : "";
    if (sourceFile) {
      const form = new FormData();
      form.append("videoFile", sourceFile);
      const response = await fetchWithAuth(
        `${API_BASE_URL}/api/shorts-queue/${encodeURIComponent(shortId)}/cut${query}`,
        { method: "POST", body: form },
        true
      );
      if (!response.ok) {
        throw await parseErrorResponse(response);
      }
      return (await response.json()) as QueuedShortResponse;
    }
    return request<QueuedShortResponse>(`/api/shorts-queue/${encodeURIComponent(shortId)}/cut${query}`, {
      method: "POST",
    });
  },

  fetchCutShortClipBlob: async (shortId: string): Promise<Blob> => {
    const response = await fetchWithAuth(
      `${API_BASE_URL}/api/shorts-queue/${encodeURIComponent(shortId)}/clip.mp4`,
      { method: "GET" },
      true
    );
    if (!response.ok) {
      throw await parseErrorResponse(response);
    }
    return response.blob();
  },
};
