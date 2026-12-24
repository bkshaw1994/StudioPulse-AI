import test from "node:test";
import assert from "node:assert/strict";
import { configureStore } from "@reduxjs/toolkit";
import uiReducer, {
  hydrateUiPrefs,
  setPreferredTimeZone,
  setSidebarCollapsed,
  setTheme,
  toggleSidebarCollapsed,
  toggleTheme,
} from "../src/store/uiSlice.ts";
import workspaceReducer, {
  bootstrapWorkspace,
  clearWorkspaceError,
  clearWorkspaceState,
  connectChannelThunk,
  deleteRunThunk,
  markOnboardingCompleted,
  refreshChannelSnapshot,
  refreshInstagramWorkspace,
  refreshProjectRuns,
  setInstagramOverview,
  setInstagramStatus,
  setSnapshot,
  upsertRun,
  type WorkspaceApiDeps,
} from "../src/store/workspaceSlice.ts";
import type {
  AiStatusResponse,
  ChannelSnapshotDto,
  GenerationRunResponse,
  ProjectResponse,
  UserSummary,
} from "../src/types/api.ts";

function createTestStore(api: WorkspaceApiDeps) {
  return configureStore({
    reducer: {
      ui: uiReducer,
      workspace: workspaceReducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({
        thunk: { extraArgument: { api } },
        serializableCheck: false,
      }),
  });
}

const sampleUser: UserSummary = {
  id: "user-1",
  email: "creator@studiopulse.ai",
  fullName: "Creator One",
  dailyFreeRunsUsed: 1,
  dailyFreeQuota: 10,
  hasByokKey: false,
  maskedByokKey: null,
};

const sampleChannel: ProjectResponse = {
  id: "proj-1",
  title: "Gaming Channel",
  description: null,
  sourceType: "CHANNEL_AUDIT",
  youtubeUrl: "https://www.youtube.com/@creator",
  defaultTone: "Hype, Entertaining & Gamer-Native",
  defaultAudience: "Gamers",
  runCount: 1,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
};

const sampleAiStatus: AiStatusResponse = {
  configured: true,
  primaryModel: "gemini-3.1-flash-lite",
  fastModel: "gemini-3.1-flash-lite",
  models: [],
};

const sampleSnapshot: ChannelSnapshotDto = {
  channelId: "UC123",
  channelTitle: "Gaming Channel",
  channelUrl: "https://www.youtube.com/@creator",
  avatarUrl: null,
  subscriberText: "10K subscribers",
  channelDescription: "Gaming",
  videoCount: 1,
  totalViews: 5000,
  averageViews: 5000,
  medianViews: 5000,
  maxViews: 5000,
  topVideoTitle: "Top Video",
  averageDaysBetweenUploads: 2,
  shortsCount: 0,
  longFormCount: 1,
  videos: [],
};

const sampleRun: GenerationRunResponse = {
  id: "run-1",
  projectId: "proj-1",
  parentRunId: null,
  runType: "YOUTUBE_URL",
  inputPayload: "url",
  modelUsed: "gemini-3.1-flash-lite",
  tone: "Hype",
  extractedContext: null,
  publishingKit: null,
  channelAudit: null,
  channelSnapshot: sampleSnapshot,
  promptTokens: 100,
  outputTokens: 200,
  totalTokens: 300,
  latencyMs: 500,
  estimatedCostUsd: 0.0001,
  cacheHit: false,
  createdAt: "2026-12-01T10:00:00Z",
};

test("uiSlice manages theme, sidebar collapse, hydration, and timezone", () => {
  const store = createTestStore({} as WorkspaceApiDeps);
  assert.equal(store.getState().ui.theme, "dusk");
  assert.equal(store.getState().ui.sidebarCollapsed, false);

  store.dispatch(
    hydrateUiPrefs({ theme: "paper", sidebarCollapsed: true, preferredTimeZone: "Asia/Kolkata" })
  );
  assert.equal(store.getState().ui.hydrated, true);
  assert.equal(store.getState().ui.theme, "paper");
  assert.equal(store.getState().ui.sidebarCollapsed, true);
  assert.equal(store.getState().ui.preferredTimeZone, "Asia/Kolkata");

  store.dispatch(toggleTheme());
  store.dispatch(toggleSidebarCollapsed());
  store.dispatch(setPreferredTimeZone("UTC"));
  assert.equal(store.getState().ui.theme, "dusk");
  assert.equal(store.getState().ui.sidebarCollapsed, false);
  assert.equal(store.getState().ui.preferredTimeZone, "UTC");

  store.dispatch(setTheme("paper"));
  store.dispatch(setSidebarCollapsed(true));
  assert.equal(store.getState().ui.theme, "paper");
  assert.equal(store.getState().ui.sidebarCollapsed, true);
});

test("workspaceSlice thunks bootstrap, cache snapshot, connect, upsert, delete, and reset", async () => {
  let analyticsCalls = 0;
  const mockApi: WorkspaceApiDeps = {
    me: async () => sampleUser,
    getMyChannel: async () => sampleChannel,
    getAiStatus: async () => sampleAiStatus,
    listProjectRuns: async () => [sampleRun],
    getChannelAnalytics: async () => {
      analyticsCalls += 1;
      return { ...sampleSnapshot, totalViews: 5000 + analyticsCalls };
    },
    connectMyChannel: async ({ channelUrl }) => ({ ...sampleChannel, youtubeUrl: channelUrl }),
    deleteRun: async () => undefined,
  };

  const store = createTestStore(mockApi);

  await store.dispatch(bootstrapWorkspace());
  assert.equal(store.getState().workspace.bootstrapped, true);
  assert.equal(store.getState().workspace.user?.email, "creator@studiopulse.ai");
  assert.equal(store.getState().workspace.runs.length, 1);
  assert.equal(store.getState().workspace.snapshot?.totalViews, 5000);

  // Condition skips redundant bootstrap once bootstrapped
  await store.dispatch(bootstrapWorkspace());

  // First refresh populates fresh snapshot and lastSnapshotFetchedAt
  await store.dispatch(
    refreshChannelSnapshot({ projectId: "proj-1", youtubeUrl: sampleChannel.youtubeUrl! })
  );
  assert.equal(analyticsCalls, 1);
  assert.equal(store.getState().workspace.snapshot?.totalViews, 5001);

  // Non-forced refresh within stale window is skipped by condition
  await store.dispatch(
    refreshChannelSnapshot({ projectId: "proj-1", youtubeUrl: sampleChannel.youtubeUrl! })
  );
  assert.equal(analyticsCalls, 1);

  // Forced refresh hits API
  await store.dispatch(
    refreshChannelSnapshot({
      projectId: "proj-1",
      youtubeUrl: sampleChannel.youtubeUrl!,
      force: true,
    })
  );
  assert.equal(analyticsCalls, 2);

  const silentRefresh = store.dispatch(
    refreshChannelSnapshot({
      projectId: "proj-1",
      youtubeUrl: sampleChannel.youtubeUrl!,
      force: true,
      silent: true,
    })
  );
  assert.equal(store.getState().workspace.loadingSnapshot, false);
  await silentRefresh;
  assert.equal(analyticsCalls, 3);

  // upsertRun adds/updates runs cleanly
  store.dispatch(upsertRun({ ...sampleRun, id: "run-2" }));
  assert.equal(store.getState().workspace.runs.length, 2);
  store.dispatch(upsertRun({ ...sampleRun, id: "run-2", totalTokens: 999 }));
  assert.equal(store.getState().workspace.runs[0].totalTokens, 999);

  await store.dispatch(deleteRunThunk("run-2"));
  assert.equal(store.getState().workspace.runs.length, 1);

  await store.dispatch(refreshProjectRuns("proj-1"));
  assert.equal(store.getState().workspace.runs.length, 1);

  await store.dispatch(connectChannelThunk({ channelUrl: "https://www.youtube.com/@next" }));
  assert.equal(store.getState().workspace.channel?.youtubeUrl, "https://www.youtube.com/@next");

  store.dispatch(markOnboardingCompleted());
  assert.equal(store.getState().workspace.user?.onboardingCompleted, true);

  store.dispatch(setSnapshot(null));
  assert.equal(store.getState().workspace.snapshot, null);
  store.dispatch(
    setInstagramOverview({
      connected: true,
      igUserId: "17841",
      username: "creator_ig",
      profileName: "Creator",
      biography: null,
      profilePictureUrl: null,
      followersCount: 1200,
      followsCount: 100,
      mediaCount: 10,
      totalReelsPublishedFromStudio: 2,
      totalRecentLikes: 500,
      totalRecentComments: 25,
      totalRecentPlays: 4000,
      recentMedia: [],
      note: null,
    })
  );
  assert.equal(store.getState().workspace.instagramOverview?.username, "creator_ig");
  store.dispatch(setInstagramStatus(null));
  await store.dispatch(refreshInstagramWorkspace({ silent: true }));
  store.dispatch(clearWorkspaceError());
  store.dispatch(clearWorkspaceState());
  assert.equal(store.getState().workspace.bootstrapped, false);
  assert.equal(store.getState().workspace.user, null);
  store.dispatch(markOnboardingCompleted());
  assert.equal(store.getState().workspace.user, null);
});
