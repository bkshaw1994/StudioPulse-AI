import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type {
  AiStatusResponse,
  ChannelSnapshotDto,
  GenerationRunResponse,
  InstagramConnectionStatusResponse,
  InstagramOverviewResponse,
  ProjectResponse,
  UserSummary,
} from "../types/api";

export interface WorkspaceApiDeps {
  me: () => Promise<UserSummary>;
  getMyChannel: () => Promise<ProjectResponse | null>;
  getAiStatus: () => Promise<AiStatusResponse>;
  listProjectRuns: (projectId: string) => Promise<GenerationRunResponse[]>;
  getChannelAnalytics: (projectId: string, channelUrl?: string) => Promise<ChannelSnapshotDto>;
  connectMyChannel: (payload: {
    channelUrl: string;
    tone?: string;
    audience?: string;
  }) => Promise<ProjectResponse>;
  deleteRun: (runId: string) => Promise<void>;
  getInstagramOverview?: () => Promise<InstagramOverviewResponse>;
  getInstagramStatus?: () => Promise<InstagramConnectionStatusResponse>;
}

export interface ThunkExtra {
  api: WorkspaceApiDeps;
}

export interface WorkspaceState {
  user: UserSummary | null;
  channel: ProjectResponse | null;
  aiStatus: AiStatusResponse | null;
  snapshot: ChannelSnapshotDto | null;
  instagramOverview: InstagramOverviewResponse | null;
  instagramStatus: InstagramConnectionStatusResponse | null;
  runs: GenerationRunResponse[];
  bootstrapped: boolean;
  loadingBootstrap: boolean;
  loadingSnapshot: boolean;
  loadingInstagram: boolean;
  connectingChannel: boolean;
  lastSnapshotFetchedAt: number | null;
  error: string | null;
}

const SNAPSHOT_STALE_MS = 60_000;

const initialState: WorkspaceState = {
  user: null,
  channel: null,
  aiStatus: null,
  snapshot: null,
  instagramOverview: null,
  instagramStatus: null,
  runs: [],
  bootstrapped: false,
  loadingBootstrap: false,
  loadingSnapshot: false,
  loadingInstagram: false,
  connectingChannel: false,
  lastSnapshotFetchedAt: null,
  error: null,
};

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export const bootstrapWorkspace = createAsyncThunk<
  {
    user: UserSummary;
    channel: ProjectResponse | null;
    aiStatus: AiStatusResponse;
    runs: GenerationRunResponse[];
    cachedSnapshot: ChannelSnapshotDto | null;
    instagramOverview: InstagramOverviewResponse | null;
    instagramStatus: InstagramConnectionStatusResponse | null;
  },
  { force?: boolean } | void,
  { extra: ThunkExtra; state: { workspace: WorkspaceState }; rejectValue: string }
>(
  "workspace/bootstrap",
  async (_arg, { extra, rejectWithValue }) => {
    try {
      const [user, channel, aiStatus, instagramOverview, instagramStatus] = await Promise.all([
        extra.api.me(),
        extra.api.getMyChannel(),
        extra.api.getAiStatus(),
        extra.api.getInstagramOverview ? extra.api.getInstagramOverview().catch(() => null) : Promise.resolve(null),
        extra.api.getInstagramStatus ? extra.api.getInstagramStatus().catch(() => null) : Promise.resolve(null),
      ]);

      let runs: GenerationRunResponse[] = [];
      let cachedSnapshot: ChannelSnapshotDto | null = null;
      if (channel) {
        runs = await extra.api.listProjectRuns(channel.id);
        const snapRun = runs.find((r) => r.channelSnapshot != null);
        cachedSnapshot = snapRun?.channelSnapshot ?? null;
      }

      return { user, channel, aiStatus, runs, cachedSnapshot, instagramOverview, instagramStatus };
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, "Failed to load workspace"));
    }
  },
  {
    condition: (arg, { getState }) => {
      if (arg && arg.force) return true;
      const { workspace } = getState();
      return !workspace.bootstrapped && !workspace.loadingBootstrap;
    },
  }
);

export const refreshChannelSnapshot = createAsyncThunk<
  { snapshot: ChannelSnapshotDto; fetchedAt: number },
  { projectId: string; youtubeUrl?: string; force?: boolean; silent?: boolean },
  { extra: ThunkExtra; state: { workspace: WorkspaceState }; rejectValue: string }
>(
  "workspace/refreshSnapshot",
  async ({ projectId, youtubeUrl }, { extra, rejectWithValue }) => {
    try {
      const snapshot = await extra.api.getChannelAnalytics(projectId, youtubeUrl);
      return { snapshot, fetchedAt: Date.now() };
    } catch (err) {
      return rejectWithValue(getErrorMessage(err, "Failed to fetch channel analytics"));
    }
  },
  {
    condition: ({ force }, { getState }) => {
      if (force) return true;
      const { workspace } = getState();
      if (workspace.loadingSnapshot) return false;
      if (!workspace.snapshot || !workspace.lastSnapshotFetchedAt) return true;
      return Date.now() - workspace.lastSnapshotFetchedAt > SNAPSHOT_STALE_MS;
    },
  }
);

export const connectChannelThunk = createAsyncThunk<
  { channel: ProjectResponse; runs: GenerationRunResponse[]; snapshot: ChannelSnapshotDto | null },
  { channelUrl: string; tone?: string },
  { extra: ThunkExtra; rejectValue: string }
>("workspace/connectChannel", async ({ channelUrl, tone }, { extra, rejectWithValue }) => {
  try {
    const channel = await extra.api.connectMyChannel({ channelUrl, tone });
    const [runs, snapshot] = await Promise.all([
      extra.api.listProjectRuns(channel.id),
      channel.youtubeUrl
        ? extra.api.getChannelAnalytics(channel.id, channel.youtubeUrl).catch(() => null)
        : Promise.resolve(null),
    ]);
    return { channel, runs, snapshot };
  } catch (err) {
    return rejectWithValue(getErrorMessage(err, "Unable to connect YouTube channel"));
  }
});

export const refreshProjectRuns = createAsyncThunk<
  GenerationRunResponse[],
  string,
  { extra: ThunkExtra; rejectValue: string }
>("workspace/refreshRuns", async (projectId, { extra, rejectWithValue }) => {
  try {
    return await extra.api.listProjectRuns(projectId);
  } catch (err) {
    return rejectWithValue(getErrorMessage(err, "Failed to refresh runs"));
  }
});

export const refreshInstagramWorkspace = createAsyncThunk<
  {
    instagramOverview: InstagramOverviewResponse | null;
    instagramStatus: InstagramConnectionStatusResponse | null;
  },
  { silent?: boolean } | void,
  { extra: ThunkExtra; rejectValue: string }
>("workspace/refreshInstagram", async (_arg, { extra }) => {
  const [instagramOverview, instagramStatus] = await Promise.all([
    extra.api.getInstagramOverview ? extra.api.getInstagramOverview().catch(() => null) : Promise.resolve(null),
    extra.api.getInstagramStatus ? extra.api.getInstagramStatus().catch(() => null) : Promise.resolve(null),
  ]);
  return { instagramOverview, instagramStatus };
});

export const deleteRunThunk = createAsyncThunk<
  string,
  string,
  { extra: ThunkExtra; rejectValue: string }
>("workspace/deleteRun", async (runId, { extra, rejectWithValue }) => {
  try {
    await extra.api.deleteRun(runId);
    return runId;
  } catch (err) {
    return rejectWithValue(getErrorMessage(err, "Failed to delete snapshot"));
  }
});

const workspaceSlice = createSlice({
  name: "workspace",
  initialState,
  reducers: {
    setSnapshot(state, action: PayloadAction<ChannelSnapshotDto | null>) {
      state.snapshot = action.payload;
      if (action.payload) {
        state.lastSnapshotFetchedAt = Date.now();
      }
    },
    setInstagramOverview(state, action: PayloadAction<InstagramOverviewResponse | null>) {
      state.instagramOverview = action.payload;
    },
    setInstagramStatus(state, action: PayloadAction<InstagramConnectionStatusResponse | null>) {
      state.instagramStatus = action.payload;
    },
    upsertRun(state, action: PayloadAction<GenerationRunResponse>) {
      const idx = state.runs.findIndex((r) => r.id === action.payload.id);
      if (idx >= 0) {
        state.runs[idx] = action.payload;
      } else {
        state.runs.unshift(action.payload);
      }
      if (action.payload.channelSnapshot) {
        state.snapshot = action.payload.channelSnapshot;
        state.lastSnapshotFetchedAt = Date.now();
      }
    },
    clearWorkspaceError(state) {
      state.error = null;
    },
    markOnboardingCompleted(state) {
      if (state.user) {
        state.user = { ...state.user, onboardingCompleted: true };
      }
    },
    clearWorkspaceState() {
      return initialState;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(bootstrapWorkspace.pending, (state) => {
        state.loadingBootstrap = true;
        state.error = null;
      })
      .addCase(bootstrapWorkspace.fulfilled, (state, action) => {
        state.loadingBootstrap = false;
        state.bootstrapped = true;
        state.user = action.payload.user;
        state.channel = action.payload.channel;
        state.aiStatus = action.payload.aiStatus;
        state.runs = action.payload.runs;
        if (action.payload.instagramOverview) {
          state.instagramOverview = action.payload.instagramOverview;
        }
        if (action.payload.instagramStatus) {
          state.instagramStatus = action.payload.instagramStatus;
        }
        if (!state.snapshot && action.payload.cachedSnapshot) {
          state.snapshot = action.payload.cachedSnapshot;
        }
      })
      .addCase(refreshInstagramWorkspace.pending, (state, action) => {
        if (!action.meta.arg?.silent) {
          state.loadingInstagram = true;
        }
      })
      .addCase(refreshInstagramWorkspace.fulfilled, (state, action) => {
        state.loadingInstagram = false;
        if (action.payload.instagramOverview) {
          state.instagramOverview = action.payload.instagramOverview;
        }
        if (action.payload.instagramStatus) {
          state.instagramStatus = action.payload.instagramStatus;
        }
      })
      .addCase(refreshInstagramWorkspace.rejected, (state) => {
        state.loadingInstagram = false;
      })
      .addCase(bootstrapWorkspace.rejected, (state, action) => {
        state.loadingBootstrap = false;
        state.error = action.payload ?? "Failed to load workspace";
      })
      .addCase(refreshChannelSnapshot.pending, (state, action) => {
        if (!action.meta.arg.silent) {
          state.loadingSnapshot = true;
        }
        state.error = null;
      })
      .addCase(refreshChannelSnapshot.fulfilled, (state, action) => {
        state.loadingSnapshot = false;
        state.snapshot = action.payload.snapshot;
        state.lastSnapshotFetchedAt = action.payload.fetchedAt;
      })
      .addCase(refreshChannelSnapshot.rejected, (state, action) => {
        state.loadingSnapshot = false;
        state.error = action.payload ?? "Failed to fetch channel analytics";
      })
      .addCase(connectChannelThunk.pending, (state) => {
        state.connectingChannel = true;
        state.error = null;
      })
      .addCase(connectChannelThunk.fulfilled, (state, action) => {
        state.connectingChannel = false;
        state.bootstrapped = true;
        state.channel = action.payload.channel;
        state.runs = action.payload.runs;
        if (action.payload.snapshot) {
          state.snapshot = action.payload.snapshot;
          state.lastSnapshotFetchedAt = Date.now();
        }
      })
      .addCase(connectChannelThunk.rejected, (state, action) => {
        state.connectingChannel = false;
        state.error = action.payload ?? "Unable to connect YouTube channel";
      })
      .addCase(refreshProjectRuns.fulfilled, (state, action) => {
        state.runs = action.payload;
      })
      .addCase(deleteRunThunk.fulfilled, (state, action) => {
        state.runs = state.runs.filter((r) => r.id !== action.payload);
      });
  },
});

export const {
  setSnapshot,
  setInstagramOverview,
  setInstagramStatus,
  upsertRun,
  clearWorkspaceError,
  markOnboardingCompleted,
  clearWorkspaceState,
} = workspaceSlice.actions;

export default workspaceSlice.reducer;
