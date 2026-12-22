import test from "node:test";
import assert from "node:assert/strict";
import { buildPageWindow, paginateItems } from "../src/lib/pagination.ts";
import {
  buildUploadGaps,
  compareTwoVideos,
  computeGapHours,
  formatGapDuration,
  selectTopComparisonPair,
  sortVideosByViews,
  sortVideosChronological,
} from "../src/lib/uploadComparison.ts";
import type { ChannelVideoDto } from "../src/types/api.ts";
import {
  ApiError,
  api,
  clearAuthSession,
  getStoredRefreshToken,
  getStoredToken,
  setStoredToken,
  storeAuthSession,
} from "../src/lib/api.ts";

function installMockBrowser(initialPath = "/dashboard") {
  const store = new Map<string, string>();
  const mockLocation = { pathname: initialPath, href: initialPath };
  const localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  (globalThis as Record<string, unknown>).window = {
    localStorage,
    location: mockLocation,
  };
  return { store, mockLocation };
}

test("paginateItems slices items, clamps out-of-range pages, and handles empty lists", () => {
  const empty = paginateItems([], 3, 6);
  assert.deepEqual(empty, {
    items: [],
    page: 1,
    pageSize: 6,
    totalItems: 0,
    totalPages: 1,
    startIndex: 0,
    endIndex: 0,
  });

  const items = Array.from({ length: 14 }, (_, i) => `v-${i + 1}`);
  const page1 = paginateItems(items, 1, 6);
  assert.equal(page1.totalPages, 3);
  assert.equal(page1.startIndex, 1);
  assert.equal(page1.endIndex, 6);
  assert.deepEqual(page1.items, ["v-1", "v-2", "v-3", "v-4", "v-5", "v-6"]);

  const clamped = paginateItems(items, 99, 6);
  assert.equal(clamped.page, 3);
  assert.equal(clamped.startIndex, 13);
  assert.equal(clamped.endIndex, 14);
  assert.deepEqual(clamped.items, ["v-13", "v-14"]);
});

test("buildPageWindow computes compact page button ranges", () => {
  assert.deepEqual(buildPageWindow(1, 3), [1, 2, 3]);
  assert.deepEqual(buildPageWindow(1, 9), [1, 2, 3, 4, 5]);
  assert.deepEqual(buildPageWindow(5, 9), [3, 4, 5, 6, 7]);
  assert.deepEqual(buildPageWindow(9, 9), [5, 6, 7, 8, 9]);
});

test("auth storage helpers store, clear, and read access + refresh tokens", () => {
  installMockBrowser();
  const cookieJar = new Map<string, string>();
  (globalThis as Record<string, unknown>).document = {
    get cookie() {
      return Array.from(cookieJar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    },
    set cookie(raw: string) {
      const first = raw.split(";")[0];
      const eq = first.indexOf("=");
      if (eq > 0) {
        const key = first.slice(0, eq).trim();
        const val = first.slice(eq + 1).trim();
        if (!val || raw.includes("Max-Age=0")) {
          cookieJar.delete(key);
        } else {
          cookieJar.set(key, val);
        }
      }
    },
  };
  try {
    assert.equal(getStoredToken(), null);

    setStoredToken("access-1");
    assert.equal(getStoredToken(), "access-1");
    assert.equal(cookieJar.get("studiopulse_jwt_token"), "access-1");

    storeAuthSession({
      token: "access-2",
      refreshToken: "refresh-2",
      tokenType: "Bearer",
      expiresInMs: 900000,
      refreshExpiresInMs: 604800000,
      user: { id: "u1", email: "a@b.com", fullName: "A", createdAt: "2026-12-10T00:00:00Z" },
    });
    assert.equal(getStoredToken(), "access-2");
    assert.equal(getStoredRefreshToken(), "refresh-2");
    assert.equal(cookieJar.get("studiopulse_jwt_token"), "access-2");
    assert.equal(cookieJar.get("studiopulse_refresh_token"), "refresh-2");

    // Cookie fallback works even if localStorage is cleared externally
    (globalThis as Record<string, { localStorage: { removeItem: (k: string) => void } }>).window.localStorage.removeItem("studiopulse_jwt_token");
    assert.equal(getStoredToken(), "access-2");

    clearAuthSession();
    assert.equal(getStoredToken(), null);
    assert.equal(getStoredRefreshToken(), null);
    assert.equal(cookieJar.has("studiopulse_jwt_token"), false);

    setStoredToken("temp");
    setStoredToken(null);
    assert.equal(getStoredToken(), null);
  } finally {
    delete (globalThis as Record<string, unknown>).document;
  }
});

test("api client transparently refreshes expired JWT on 401 and deduplicates concurrent refreshes", async () => {
  const { mockLocation } = installMockBrowser("/dashboard");
  storeAuthSession({
    token: "expired-jwt",
    refreshToken: "valid-refresh-1",
    tokenType: "Bearer",
    expiresInMs: 900000,
    refreshExpiresInMs: 604800000,
    user: { id: "u1", email: "a@b.com", fullName: "A", createdAt: "2026-12-10T00:00:00Z" },
  });

  let refreshCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/api/auth/refresh")) {
      refreshCalls++;
      return new Response(
        JSON.stringify({
          token: "fresh-jwt",
          refreshToken: "valid-refresh-2",
          tokenType: "Bearer",
          expiresInMs: 900000,
          refreshExpiresInMs: 604800000,
          user: { id: "u1", email: "a@b.com", fullName: "A", createdAt: "2026-12-10T00:00:00Z" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    const authHeader = new Headers(init?.headers).get("Authorization");
    if (authHeader === "Bearer expired-jwt") {
      return new Response(JSON.stringify({ title: "Unauthorized", detail: "Expired" }), { status: 401 });
    }
    if (url.endsWith("/api/channel")) {
      return new Response(null, { status: 204 });
    }
    return new Response(
      JSON.stringify({ id: "u1", email: "a@b.com", fullName: "A", createdAt: "2026-12-10T00:00:00Z" }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const [me, chan] = await Promise.all([api.me(), api.getMyChannel()]);
    assert.equal(me.email, "a@b.com");
    assert.equal(chan, null);
    assert.equal(refreshCalls, 1);
    assert.equal(getStoredToken(), "fresh-jwt");
    assert.equal(getStoredRefreshToken(), "valid-refresh-2");
    assert.equal(mockLocation.href, "/dashboard");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("api client redirects to login on unrecoverable 401 and surfaces ProblemDetail field errors", async () => {
  const { mockLocation } = installMockBrowser("/video-analytics");
  storeAuthSession({
    token: "expired-jwt",
    refreshToken: "revoked-refresh",
    tokenType: "Bearer",
    expiresInMs: 900000,
    refreshExpiresInMs: 604800000,
    user: { id: "u1", email: "a@b.com", fullName: "A", createdAt: "2026-12-10T00:00:00Z" },
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith("/api/auth/refresh")) {
      return new Response(JSON.stringify({ title: "Unauthorized" }), { status: 401 });
    }
    if (url.endsWith("/api/projects")) {
      return new Response(
        JSON.stringify({
          title: "Validation Error",
          detail: "Invalid payload",
          errors: { title: "Title is required" },
        }),
        { status: 400 }
      );
    }
    if (url.endsWith("/api/auth/logout")) {
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ title: "Unauthorized", detail: "Token expired" }), { status: 401 });
  }) as typeof fetch;

  try {
    await assert.rejects(() => api.me(), ApiError);
    assert.equal(mockLocation.href, "/login?reason=session_expired");
    assert.equal(getStoredToken(), null);

    await assert.rejects(
      () => api.createProject({ title: "" }),
      (err: ApiError) => err.status === 400 && err.message.includes("Title is required")
    );

    setStoredToken("t");
    await api.logout();
    assert.equal(getStoredToken(), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("api client exercises all workspace, AI, thumbnail, YouTube Publish, and SSE endpoints", async () => {
  installMockBrowser("/dashboard");
  storeAuthSession({
    token: "valid-jwt",
    refreshToken: "refresh-token",
    tokenType: "Bearer",
    expiresInMs: 900000,
    refreshExpiresInMs: 604800000,
    user: { id: "u1", email: "a@b.com", fullName: "A", createdAt: "2026-12-10T00:00:00Z" },
  });

  const calledUrls: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calledUrls.push(url);
    if (url.endsWith("/api/auth/refresh")) {
      return new Response(
        JSON.stringify({
          token: "rotated-jwt",
          refreshToken: "rotated-refresh",
          tokenType: "Bearer",
          expiresInMs: 900000,
          refreshExpiresInMs: 604800000,
          user: { id: "u1", email: "a@b.com", fullName: "A", createdAt: "2026-12-10T00:00:00Z" },
        }),
        { status: 200 }
      );
    }
    if (url.endsWith("/api/ai/generate/stream")) {
      const sseBody = [
        'event: stage\ndata: {"stage":"STAGE:EXTRACTING"}\n\n',
        'event: stage\ndata: {"stage":"STAGE:DRAFTING"}\n\n',
        'event: done\ndata: {"cacheHit":true,"run":{"id":"r1","projectId":"p1","parentRunId":null,"runType":"PUBLISHING_KIT","inputPayload":"x","modelUsed":"m","tone":"t","extractedContext":null,"publishingKit":null,"channelAudit":null,"channelSnapshot":null,"promptTokens":1,"outputTokens":1,"totalTokens":2,"latencyMs":10,"estimatedCostUsd":0,"cacheHit":true,"createdAt":"2026-12-10T00:00:00Z"}}\n\n',
      ].join("");
      return new Response(sseBody, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }
    if (url.endsWith("/api/projects/p1") || url.endsWith("/api/ai/runs/r1")) {
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  try {
    await api.health();
    await api.register({
      fullName: "U",
      email: "u@e.com",
      password: "password123",
      youtubeChannelUrl: "https://www.youtube.com/@bkshaw1994",
      googleOauthToken: "ya29.test",
    });
    await api.connectYoutubeOauthToken({ oauthToken: "ya29.test", clientId: "cid", clientSecret: "sec" });
    assert.ok(calledUrls.some((u) => u.endsWith("/api/youtube/oauth/token")));
    await api.completeOnboarding();
    assert.ok(calledUrls.some((u) => u.endsWith("/api/auth/onboarding/complete")));
    await api.login({ email: "u@e.com", password: "password123" });
    assert.equal(await api.refreshSession(), true);
    await api.connectMyChannel({ channelUrl: "@bkshaw1994", notes: "n", tone: "Hype", audience: "Gamers" });
    await api.getChannelVideo("4OB80xxHKO0");
    await api.getApiKeyStatus();
    await api.saveApiKey("AIzaTest1234");
    await api.deleteApiKey();
    await api.listProjects();
    await api.getProject("p1");
    await api.getDashboardStats();
    await api.updateProject("p1", { title: "Updated" });
    await api.deleteProject("p1");
    await api.listProjectRuns("p1");
    await api.getChannelAnalytics("p1", "@bkshaw1994");
    await api.getChannelAnalytics("p1");
    await api.getAiStatus();
    await api.generate({ projectId: "p1", mode: "TEXT", rawContent: "sample transcript" });

    const dummyBlob = new Blob(["hello"], { type: "audio/mp3" }) as File;
    await api.generateWithMedia({
      projectId: "p1",
      youtubeUrl: "https://youtu.be/abc123",
      rawContent: "notes",
      tone: "Crisp",
      model: "gemini-4-hydrogen",
      mediaClip: dummyBlob,
    });

    const imgBlob = new Blob(["png"], { type: "image/png" }) as File;
    await api.critiqueThumbnail({
      projectId: "p1",
      image: imgBlob,
      titleCandidates: ["Title 1", "  "],
      tone: "Hype",
      model: "gemini-4-hydrogen",
    });

    await api.regenerateSection("r1", { section: "TITLES", modifier: "PUNCHIER" });
    await api.deleteRun("r1");

    const stages: string[] = [];
    let doneRunId = "";
    await api.streamGenerate(
      { projectId: "p1", mode: "TEXT", rawContent: "stream test" },
      {
        onStage: (s) => stages.push(s),
        onDone: (run, cacheHit) => {
          assert.equal(cacheHit, true);
          doneRunId = run.id;
        },
        onError: (msg) => assert.fail(`Unexpected error: ${msg}`),
      }
    );
    assert.deepEqual(stages, ["STAGE:EXTRACTING", "STAGE:DRAFTING"]);
    assert.equal(doneRunId, "r1");

    await api.getYoutubePublishStatus();
    await api.saveYoutubeOauthCredentials({ clientId: "cid", clientSecret: "csec" });
    await api.getYoutubeOauthAuthorizeUrl();
    await api.disconnectYoutubeOauth();
    await api.getInstagramStatus();
    await api.getInstagramOverview();
    await api.saveInstagramCredentials({
      appId: "1234567890",
      appSecret: "meta-secret",
      configId: "2255617182006059",
    });
    await api.getInstagramAuthorizeUrl();
    await api.connectInstagramWithToken({ accessToken: "IGQVJ-token-sample-value", igUserId: "178414" });
    await api.disconnectInstagram();
    await api.publishYoutubeShortToInstagram({
      videoId: "abc123Short",
      title: "Clutch Finish",
      youtubeUrl: "https://www.youtube.com/shorts/abc123Short",
      caption: "Clutch Finish #reels",
    });
    await api.publishYoutubeShortToInstagram({
      videoId: "abc123Short",
      title: "Clutch Finish",
      videoFile: new Blob(["mp4"], { type: "video/mp4" }) as File,
    });
    await api.postQueuedShortToInstagram("short-1", { useAutoCut: true });
    await api.postQueuedShortToInstagram("short-1", {
      videoFile: new Blob(["mp4"], { type: "video/mp4" }) as File,
    });
    await api.getLiveYoutubeVideo("4OB80xxHKO0");
    await api.updateYoutubeVideo("4OB80xxHKO0", { title: "T", description: "D", tags: ["ps5"] });
    await api.uploadYoutubeThumbnail("4OB80xxHKO0", "data:image/png;base64,AA==");
    await api.rollbackYoutubeRevision("4OB80xxHKO0", "rev-1");
    await api.listYoutubeRevisions();
    await api.refreshYoutubeRevisionImpact("rev-1");
    await api.startAsyncGeneration({ projectId: "p1", mode: "TEXT", rawContent: "async" });
    await api.getAsyncJobStatus("job-1");
    await api.recommendThumbnails({ videoId: "4OB80xxHKO0", customFocus: "boss" });
    await api.generateThumbnailImage({ videoId: "4OB80xxHKO0", prompt: "glowing eye" });
    await api.getYoutubeAutoReplySettings();
    await api.saveYoutubeAutoReplySettings({ enabled: true, instructions: "Friendly" });
    await api.listYoutubeAutoReplyComments();
    await api.scanYoutubeAutoReplyNow();
    await api.previewYoutubeAutoReply({ commentText: "Nice guide", videoTitle: "Boss Guide" });
    await api.postYoutubeAutoReplyManual({ commentId: "c1", replyText: "Thanks!" });

    assert.ok(calledUrls.length >= 30);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("uploadComparison computes upload cycle gaps, last-two comparison, and top content pairs", () => {
  const nowMs = Date.parse("2026-12-10T12:00:00Z");
  const sampleVideos: ChannelVideoDto[] = [
    {
      videoId: "v_latest",
      title: "Rockbreaker Takedown",
      url: "https://www.youtube.com/shorts/v_latest",
      thumbnailUrl: "https://i.ytimg.com/vi/v_latest/hqdefault.jpg",
      publishedAt: "2026-12-10T02:00:00Z",
      views: 300,
      ratingAverage: 5,
      ratingCount: 15,
      descriptionSnippet: "Short clip",
      shortVideo: true,
      titleLength: 20,
      watchTimeMinutes: 120,
      subscribersGained: 4,
    },
    {
      videoId: "v_prev",
      title: "Horizon Forbidden West Complete Walkthrough & Trophy Guide Part 1",
      url: "https://www.youtube.com/watch?v=v_prev",
      thumbnailUrl: "https://i.ytimg.com/vi/v_prev/hqdefault.jpg",
      publishedAt: "2026-12-08T14:00:00Z",
      views: 600,
      ratingAverage: 4.9,
      ratingCount: 24,
      descriptionSnippet: "Long guide",
      shortVideo: false,
      titleLength: 65,
      watchTimeMinutes: 840,
      subscribersGained: 10,
    },
    {
      videoId: "v_top",
      title: "Shellsnapper 1HP Boss Victory",
      url: "https://www.youtube.com/watch?v=v_top",
      thumbnailUrl: "https://i.ytimg.com/vi/v_top/hqdefault.jpg",
      publishedAt: "2026-12-01T14:00:00Z",
      views: 2400,
      ratingAverage: 4.8,
      ratingCount: 120,
      descriptionSnippet: "Boss guide",
      shortVideo: false,
      titleLength: 29,
      watchTimeMinutes: 2500,
      subscribersGained: 32,
    },
  ];

  assert.equal(formatGapDuration(null), "—");
  assert.equal(formatGapDuration(0.5), "30m");
  assert.equal(formatGapDuration(9.25), "9h 15m");
  assert.equal(formatGapDuration(36), "1d 12h");
  assert.equal(computeGapHours("2026-12-10T02:00:00Z", "2026-12-08T14:00:00Z"), 36);
  assert.equal(computeGapHours(undefined, "2026-12-08T14:00:00Z"), null);

  const ordered = sortVideosChronological(sampleVideos);
  assert.equal(ordered[0].videoId, "v_latest");
  assert.equal(sortVideosByViews(sampleVideos)[0].videoId, "v_top");

  const gaps = buildUploadGaps(sampleVideos, 4.0);
  assert.equal(gaps.length, 2);
  assert.equal(gaps[0].gapHours, 36);
  assert.equal(gaps[0].cadenceStatus, "faster");
  assert.equal(gaps[1].gapDays, 7);
  assert.equal(gaps[1].cadenceStatus, "slower");
  assert.equal(buildUploadGaps(sampleVideos, 0).length, 2);

  const headToHead = compareTwoVideos(ordered[0], ordered[1], nowMs);
  assert.equal(headToHead.gapBetweenFormatted, "1d 12h");
  assert.ok(headToHead.metrics.some((m) => m.label === "Watch Time"));
  assert.ok(headToHead.metrics.some((m) => m.label === "Subscribers Gained"));
  assert.ok(headToHead.takeaways.length >= 2);

  const topPair = selectTopComparisonPair(sampleVideos, "top_pair");
  assert.equal(topPair.left?.videoId, "v_top");
  assert.equal(topPair.right?.videoId, "v_prev");

  const formatPair = selectTopComparisonPair(sampleVideos, "format_leaders");
  assert.equal(formatPair.left?.videoId, "v_top");
  assert.equal(formatPair.right?.videoId, "v_latest");

  const topVsLatest = selectTopComparisonPair(sampleVideos, "top_vs_latest");
  assert.equal(topVsLatest.left?.videoId, "v_top");
  assert.equal(topVsLatest.right?.videoId, "v_latest");

  assert.equal(selectTopComparisonPair([], "top_pair").left, null);
});
