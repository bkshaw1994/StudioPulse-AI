"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  Database,
  FileText,
  Film,
  GitCompare,
  History,
  Image as ImageIcon,
  Instagram,
  Loader2,
  Play,
  ArrowLeftRight,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  Youtube,
} from "lucide-react";
import { OnboardingTutorialModal } from "@/components/OnboardingTutorialModal";
import { PaginationBar } from "@/components/PaginationBar";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingState } from "@/components/LoadingState";
import { StudioOutputCards } from "@/components/StudioOutputCards";
import { HydrationSafeDateTime } from "@/components/HydrationSafeDateTime";
import { VersionDiffDrawer } from "@/components/VersionDiffDrawer";
import { api } from "@/lib/api";
import { computeFormatMetrics } from "@/lib/formatMetrics";
import { paginateItems } from "@/lib/pagination";
import { useAppDispatch } from "@/store/hooks";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";
import {
  bootstrapWorkspace,
  connectChannelThunk,
  deleteRunThunk,
  markOnboardingCompleted,
  refreshProjectRuns,
  upsertRun,
} from "@/store/workspaceSlice";
import {
  GenerationRunResponse,
  InstagramOverviewResponse,
  ModifierType,
  PublishingKitDto,
  SectionType,
} from "@/types/api";

const SAMPLE_GAMING_TRANSCRIPT = `Yo what is up squad! Today we are doing an insane solo-to-Radiant ranked climb after the massive new patch dropped—and they completely reworked the meta loadout.

At 00:00 we jump straight into the patch breakdown and why everyone is sleeping on the buffed burst rifle.
Around 01:45 we load into game one on Ascent where our entire team goes down 3-9 before a wild 1v4 clutch round flips the whole momentum.
At 04:20 we break down the exact crosshair placement, utility timing, and rotation reads that won us four straight overtime rounds.
Finally at 07:10 we review the rank-up match stats and drop the full sensitivity & loadout code in the pinned comment.`;

const STUDIO_TONE_PRESETS = [
  "Hype, Entertaining & Gamer-Native",
  "Chill Gameplay & Commentary",
  "Competitive & Meta Breakdown",
  "Funny Highlights & Banter",
  "Authoritative & Engaging",
];

type PipelineStage = "IDLE" | "STAGE:EXTRACTING" | "STAGE:DRAFTING" | "STAGE:SCORING" | "DONE";
type StudioInputMode = "YOUTUBE_URL" | "TEXT";

export default function ChannelDashboardPage() {
  const dispatch = useAppDispatch();
  const {
    user,
    channel,
    runs,
    aiStatus,
    snapshot: channelSnapshot,
    loading,
    connectingChannel: connecting,
    error: workspaceError,
  } = useStudioWorkspace();

  const [activeRun, setActiveRun] = useState<GenerationRunResponse | null>(null);

  // Connect / switch channel input
  const [connectUrl, setConnectUrl] = useState("");
  const [editingChannelUrl, setEditingChannelUrl] = useState(false);

  // Publishing Studio inputs (unique to Dashboard)
  const [mode, setMode] = useState<StudioInputMode>("YOUTUBE_URL");
  const [rawContent, setRawContent] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [mediaClip, setMediaClip] = useState<File | null>(null);
  const [tone, setTone] = useState("Hype, Entertaining & Gamer-Native");
  const [selectedModel, setSelectedModel] = useState("");

  // Execution & channel summary
  const [running, setRunning] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>("IDLE");
  const [regeneratingSection, setRegeneratingSection] = useState<SectionType | null>(null);
  const [diffOpen, setDiffOpen] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [localError, setLocalError] = useState<string | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [savingTutorial, setSavingTutorial] = useState(false);
  const [tutorialAutoChecked, setTutorialAutoChecked] = useState(false);
  const [instagramOverview, setInstagramOverview] = useState<InstagramOverviewResponse | null>(null);
  const error = localError ?? workspaceError;
  const setError = setLocalError;

  useEffect(() => {
    if (!user) return;
    void api
      .getInstagramOverview()
      .then((res) => setInstagramOverview(res))
      .catch(() => {
        // optional Instagram status
      });
  }, [user]);

  useEffect(() => {
    if (loading || !user || tutorialAutoChecked) return;
    const requestedFromQuery =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("tutorial") === "1";
    if (user.onboardingCompleted === false || requestedFromQuery) {
      setTutorialOpen(true);
    }
    setTutorialAutoChecked(true);
  }, [loading, user, tutorialAutoChecked]);

  // Keep Dashboard history focused on Publishing Kits (Channel Audits live in /channel-analytics)
  const packagingRuns = useMemo(
    () => runs.filter((r) => r.publishingKit != null),
    [runs]
  );
  const pagedHistory = paginateItems(packagingRuns, historyPage, 5);

  const formatSummary = useMemo(() => {
    const allVideos = channelSnapshot?.videos ?? [];
    const longStats = computeFormatMetrics(
      allVideos.filter((v) => !v.shortVideo),
      "long"
    );
    const shortStats = computeFormatMetrics(
      allVideos.filter((v) => v.shortVideo),
      "short"
    );
    return { longStats, shortStats };
  }, [channelSnapshot]);

  useEffect(() => {
    if (aiStatus?.primaryModel && !selectedModel) {
      setSelectedModel(aiStatus.primaryModel);
    }
  }, [aiStatus, selectedModel]);

  const channelUrlInitRef = useRef<string | null>(null);

  useEffect(() => {
    if (channel) {
      setTone(channel.defaultTone);
      if (channel.youtubeUrl && channelUrlInitRef.current !== channel.youtubeUrl) {
        channelUrlInitRef.current = channel.youtubeUrl;
        setConnectUrl(channel.youtubeUrl);
      }
    }
  }, [channel]);

  useEffect(() => {
    if (!activeRun && packagingRuns.length > 0) {
      setActiveRun(packagingRuns[0]);
    }
  }, [activeRun, packagingRuns]);

  const handleConnectChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!connectUrl.trim()) return;
    setLocalError(null);
    try {
      const res = await dispatch(
        connectChannelThunk({ channelUrl: connectUrl.trim(), tone })
      ).unwrap();
      setEditingChannelUrl(false);
      setActiveRun(res.runs.find((r) => r.publishingKit != null) ?? null);
    } catch (err) {
      setLocalError(
        typeof err === "string"
          ? err
          : err instanceof Error
          ? err.message
          : "Unable to connect YouTube channel"
      );
    }
  };

  const handleRunStudio = async () => {
    if (!channel) return;
    setError(null);

    if (mode === "TEXT" && !rawContent.trim()) {
      setError("Paste a transcript or notes first, or click Load Gaming Sample.");
      return;
    }
    if (mode === "YOUTUBE_URL" && !youtubeUrl.trim() && !mediaClip && !rawContent.trim()) {
      setError("Paste a YouTube Video URL or upload an audio/video clip.");
      return;
    }

    setRunning(true);
    try {
      if (mode === "YOUTUBE_URL" && mediaClip) {
        setPipelineStage("STAGE:EXTRACTING");
        const result = await api.generateWithMedia({
          projectId: channel.id,
          youtubeUrl: youtubeUrl.trim() || undefined,
          rawContent: rawContent.trim() || undefined,
          tone,
          model: selectedModel || undefined,
          mediaClip,
        });
        setPipelineStage("DONE");
        setActiveRun(result);
        dispatch(upsertRun(result));
        void dispatch(refreshProjectRuns(channel.id));
        return;
      }

      setPipelineStage("STAGE:EXTRACTING");
      await api.streamGenerate(
        {
          projectId: channel.id,
          mode,
          rawContent: rawContent.trim() || undefined,
          youtubeUrl: youtubeUrl.trim() || undefined,
          tone,
          model: selectedModel || undefined,
        },
        {
          onStage: (stage) => {
            if (
              stage === "STAGE:EXTRACTING" ||
              stage === "STAGE:DRAFTING" ||
              stage === "STAGE:SCORING"
            ) {
              setPipelineStage(stage);
            }
          },
          onDone: async (run) => {
            setPipelineStage("DONE");
            setActiveRun(run);
            dispatch(upsertRun(run));
            void dispatch(refreshProjectRuns(channel.id));
          },
          onError: (msg) => {
            setError(msg);
            setPipelineStage("IDLE");
          },
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pipeline execution failed");
      setPipelineStage("IDLE");
    } finally {
      setRunning(false);
    }
  };

  const handleRegenerateSection = async (section: SectionType, modifier: ModifierType) => {
    if (!activeRun || !channel) return;
    setError(null);
    setRegeneratingSection(section);
    try {
      const childRun = await api.regenerateSection(activeRun.id, { section, modifier });
      setActiveRun(childRun);
      dispatch(upsertRun(childRun));
      void dispatch(refreshProjectRuns(channel.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Section regeneration failed");
    } finally {
      setRegeneratingSection(null);
    }
  };

  const handleCherryPick = (
    field: "seoTitles" | "seoDescription" | "chapters" | "shortsClips" | "socialHooks",
    sourceKit: PublishingKitDto
  ) => {
    if (!activeRun || !activeRun.publishingKit) return;
    setActiveRun({
      ...activeRun,
      publishingKit: {
        ...activeRun.publishingKit,
        [field]: sourceKit[field],
      },
    });
  };

  const handleCompleteTutorial = async () => {
    setSavingTutorial(true);
    try {
      await api.completeOnboarding();
      dispatch(markOnboardingCompleted());
      setTutorialOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save onboarding state");
    } finally {
      setSavingTutorial(false);
    }
  };

  const handleDeleteRun = async (runId: string) => {
    if (!channel) return;
    await dispatch(deleteRunThunk(runId)).unwrap();
    if (activeRun?.id === runId) {
      const remaining = packagingRuns.filter((r) => r.id !== runId);
      setActiveRun(remaining[0] ?? null);
    }
  };

  if (loading) {
    return <StudioLoadingState />;
  }

  if (!channel && workspaceError) {
    return (
      <StudioShell
        user={user}
        aiConfigured={aiStatus?.configured}
        pageTitle="Channel Studio"
        pageSubtitle="Workspace Load Error"
      >
        <main className="mx-auto flex w-full max-w-xl flex-1 items-center justify-center p-6">
          <div className="w-full rounded-2xl border border-studio-rose/40 bg-studio-surface p-6 text-center space-y-4">
            <h1 className="text-lg font-bold text-studio-ink">Could not load your workspace</h1>
            <p className="text-xs text-studio-rose">{workspaceError}</p>
            <button
              type="button"
              onClick={() => void dispatch(bootstrapWorkspace())}
              className="inline-flex items-center gap-2 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Workspace Load
            </button>
          </div>
        </main>
      </StudioShell>
    );
  }

  // Onboarding: User hasn't connected their YouTube channel yet
  if (!channel) {
    return (
      <StudioShell
        user={user}
        aiConfigured={aiStatus?.configured}
        pageTitle="Connect Your YouTube Channel"
        pageSubtitle="Single-Channel Studio Setup"
        onOpenTutorial={() => setTutorialOpen(true)}
      >
        <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center p-4">
          <div className="w-full rounded-2xl border border-studio-border bg-studio-surface p-6 sm:p-8 shadow-xl space-y-6">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-studio-accent/15 border border-studio-accent/30">
                <Tv className="h-6 w-6 text-studio-accent" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-studio-ink">Connect Your YouTube Channel</h1>
                <p className="text-xs text-studio-muted">
                  1 channel per account &bull; Only your channel URL or{" "}
                  <code className="font-mono">@handle</code> is required
                </p>
              </div>
            </div>

            <p className="text-sm text-studio-muted leading-relaxed">
              Paste your YouTube channel link below to connect your workspace across Channel Analytics,
              Long vs. Shorts Content Analytics, Thumbnail Studio, and Publishing Kit generation.
            </p>

            {error && (
              <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
                {error}
              </div>
            )}

            <form onSubmit={handleConnectChannel} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                  YouTube Channel URL or @handle *
                </label>
                <input
                  type="text"
                  required
                  value={connectUrl}
                  onChange={(e) => setConnectUrl(e.target.value)}
                  placeholder="https://www.youtube.com/@yourchannel or @yourhandle"
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-4 py-3 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={connecting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-studio-accent px-5 py-3 text-sm font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-60"
              >
                {connecting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Connecting Channel...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Connect Channel</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </main>

        <OnboardingTutorialModal
          open={tutorialOpen}
          youtubeChannelUrl={user?.youtubeChannelUrl}
          saving={savingTutorial}
          onComplete={handleCompleteTutorial}
          onClose={() => setTutorialOpen(false)}
        />
      </StudioShell>
    );
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Studio Home"
      pageSubtitle={channelSnapshot?.channelTitle || channel.title}
      onOpenTutorial={() => setTutorialOpen(true)}
      headerActions={
        <>
          {editingChannelUrl ? (
            <form onSubmit={handleConnectChannel} className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <input
                type="text"
                required
                value={connectUrl}
                onChange={(e) => setConnectUrl(e.target.value)}
                placeholder="https://www.youtube.com/@handle"
                className="w-full sm:w-56 min-w-0 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={connecting}
                className="rounded-xl bg-studio-accent px-3 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
              >
                {connecting ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => setEditingChannelUrl(false)}
                className="rounded-xl border border-studio-border px-2.5 py-1.5 text-xs text-studio-muted hover:text-studio-ink"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEditingChannelUrl(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-muted hover:border-studio-accent hover:text-studio-ink"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Switch Channel
            </button>
          )}

          <button
            type="button"
            disabled={packagingRuns.length < 1}
            onClick={() => setDiffOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-elevated px-3.5 py-1.5 text-xs font-semibold text-studio-ink hover:border-studio-pulse/60 disabled:opacity-40"
          >
            <GitCompare className="h-3.5 w-3.5 text-studio-pulse" />
            Version Diff ({packagingRuns.length})
          </button>
        </>
      }
    >
      <main className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 py-4 sm:py-6 space-y-6">
        {/* 1. Compact Connected Channel Overview Card (Summary numbers only — graphs & tables live on dedicated routes) */}
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {channelSnapshot?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={channelSnapshot.avatarUrl}
                  alt={channelSnapshot.channelTitle}
                  className="h-11 w-11 shrink-0 rounded-full border border-studio-border object-cover"
                />
              ) : (
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-studio-accent/15 border border-studio-accent/30 font-bold text-studio-accent">
                  {(channelSnapshot?.channelTitle || channel.title).slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold text-studio-ink truncate">
                    {channelSnapshot?.channelTitle || channel.title}
                  </h1>
                  {channelSnapshot?.subscriberText && (
                    <span className="rounded-full border border-studio-accent/35 bg-studio-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-studio-accent">
                      {channelSnapshot.subscriberText}
                    </span>
                  )}
                  {instagramOverview?.connected ? (
                    <Link
                      href="/youtube-publish#instagram-reels"
                      className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/40 bg-fuchsia-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-fuchsia-300 hover:bg-fuchsia-500/20"
                    >
                      <Instagram className="h-3 w-3" />
                      IG @{instagramOverview.username || "connected"}
                      {instagramOverview.followersCount != null &&
                        ` • ${instagramOverview.followersCount.toLocaleString()} followers`}
                    </Link>
                  ) : (
                    <Link
                      href="/youtube-publish#instagram-reels"
                      className="inline-flex items-center gap-1 rounded-full border border-studio-border bg-studio-bg px-2.5 py-0.5 text-[11px] font-medium text-studio-muted hover:border-fuchsia-400 hover:text-studio-ink"
                    >
                      <Instagram className="h-3 w-3 text-fuchsia-400" />
                      Connect Instagram Reels
                    </Link>
                  )}
                </div>
                {channel.youtubeUrl && (
                  <p className="truncate font-mono text-xs text-studio-muted">{channel.youtubeUrl}</p>
                )}
              </div>
            </div>
          </div>

          {/* 4 quick numeric counters (details are in their respective routes) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <SummaryStat
              label="Synced Catalog"
              value={
                channelSnapshot
                  ? `${channelSnapshot.longFormCount} Long / ${channelSnapshot.shortsCount} Shorts`
                  : "—"
              }
            />
            <SummaryStat
              label="Catalog Views"
              value={channelSnapshot ? channelSnapshot.totalViews.toLocaleString() : "—"}
            />
            <SummaryStat
              label="Long Video Avg"
              value={
                formatSummary.longStats.count > 0
                  ? `${Math.round(formatSummary.longStats.avgViews).toLocaleString()} views`
                  : "—"
              }
            />
            <SummaryStat
              label="Shorts Avg"
              value={
                formatSummary.shortStats.count > 0
                  ? `${Math.round(formatSummary.shortStats.avgViews).toLocaleString()} views`
                  : "—"
              }
            />
          </div>
        </section>

        {/* 2. Dedicated Workspace Routes Directory (No duplicate widgets on Dashboard) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
              Workspace Modules
            </h2>
            <span className="text-[11px] text-studio-muted">
              Each workflow opens in its own focused page
            </span>
          </div>
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            <WorkspaceLinkCard
              href="/channel-analytics"
              title="Channel Analytics"
              description="Overview charts, channel health score & AI areas of improvement"
              icon={<BarChart3 className="h-4 w-4 text-studio-emerald" />}
            />
            <WorkspaceLinkCard
              href="/video-analytics"
              title="Content Analytics"
              description="Separate Long Video vs. Shorts metrics & video list"
              icon={<Film className="h-4 w-4 text-studio-accent" />}
            />
            <WorkspaceLinkCard
              href="/upload-comparison"
              title="Upload & Top Compare"
              description="Upload cycle gaps & side-by-side video comparison"
              icon={<GitCompare className="h-4 w-4 text-studio-pulse" />}
            />
            <WorkspaceLinkCard
              href="/best-upload-time"
              title="Best Upload Time"
              description="Suggested next upload day & time slot to maximize views"
              icon={<Clock className="h-4 w-4 text-studio-amber" />}
            />
            <WorkspaceLinkCard
              href="/day-wise-data"
              title="Day-Wise Data"
              description="Calendar date upload log, daily views & CSV export"
              icon={<Calendar className="h-4 w-4 text-studio-pulse" />}
            />
            <WorkspaceLinkCard
              href="/thumbnail-studio"
              title="Thumbnail Studio"
              description="CTR vision critic & AI thumbnail concept generator"
              icon={<ImageIcon className="h-4 w-4 text-studio-pulse" />}
            />
            <WorkspaceLinkCard
              href="/youtube-publish"
              title="Direct Publish"
              badge="BETA"
              description="Connect YouTube & Instagram OAuth, push updates & Reels"
              icon={<Send className="h-4 w-4 text-studio-amber" />}
            />
          </div>
        </section>

        {/* 3. Video Publishing Kit Studio (Unique to Dashboard: Video URL / Transcript -> Titles, Chapters, Shorts Clips, Social Hooks) */}
        <section className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left Column: Inputs + Stepper + Packaging History */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-studio-ink">Video Publishing Kit Generator</h2>
                  <p className="text-[11px] text-studio-muted">
                    Generate ranked titles, 00:00 chapters, Shorts timestamps &amp; hooks
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-studio-border bg-studio-bg p-1">
                <button
                  type="button"
                  onClick={() => setMode("YOUTUBE_URL")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                    mode === "YOUTUBE_URL"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  <Youtube className="h-3.5 w-3.5" />
                  Video URL / Clip
                </button>
                <button
                  type="button"
                  onClick={() => setMode("TEXT")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                    mode === "TEXT"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Transcript / Notes
                </button>
              </div>

              {mode === "TEXT" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
                      Raw Transcript or Outline
                    </label>
                    <button
                      type="button"
                      onClick={() => setRawContent(SAMPLE_GAMING_TRANSCRIPT)}
                      className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-[11px] text-studio-muted hover:border-studio-accent hover:text-studio-ink"
                    >
                      Load Gaming Sample
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    value={rawContent}
                    onChange={(e) => setRawContent(e.target.value)}
                    placeholder="Paste your video transcript, timestamps, or rough outline..."
                    className="w-full rounded-xl border border-studio-border bg-studio-bg p-3 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none leading-relaxed"
                  />
                </div>
              )}

              {mode === "YOUTUBE_URL" && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                      YouTube Video URL
                    </label>
                    <input
                      type="url"
                      value={youtubeUrl}
                      onChange={(e) => setYoutubeUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                      Optional Audio/Video Clip (Gemini Multimodal)
                    </label>
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-studio-border bg-studio-bg px-4 py-3 text-xs text-studio-muted hover:border-studio-accent hover:text-studio-ink">
                      <Upload className="h-4 w-4 text-studio-accent shrink-0" />
                      <span className="truncate">
                        {mediaClip ? mediaClip.name : "Upload MP3/MP4/WAV clip (optional)"}
                      </span>
                      <input
                        type="file"
                        accept="audio/*,video/*"
                        onChange={(e) => setMediaClip(e.target.files?.[0] ?? null)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                      Supplementary Notes / Transcript (Optional)
                    </label>
                    <textarea
                      rows={3}
                      value={rawContent}
                      onChange={(e) => setRawContent(e.target.value)}
                      placeholder="Add extra context or timestamps..."
                      className="w-full rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                    Tone
                  </label>
                  <input
                    type="text"
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                    Reasoning Model
                  </label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                  >
                    {(aiStatus?.models ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.tier})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {STUDIO_TONE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTone(preset)}
                    className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                      tone === preset
                        ? "border-studio-accent bg-studio-accent/15 text-studio-accent"
                        : "border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              {error && (
                <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-3.5 py-2.5 text-xs text-studio-rose">
                  {error}
                </div>
              )}
              <button
                type="button"
                disabled={running}
                onClick={handleRunStudio}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-studio-accent px-4 py-2.5 text-sm font-semibold text-studio-accent-ink shadow-sm hover:opacity-90 disabled:opacity-50"
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Running 3-Step Pipeline...</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Generate Publishing Kit</span>
                  </>
                )}
              </button>
            </div>

            {/* Live Pipeline Stepper */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
                Live Pipeline Stepper
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <PipelineStep
                  label="1. Extracting Facts"
                  active={pipelineStage === "STAGE:EXTRACTING"}
                  done={
                    pipelineStage === "STAGE:DRAFTING" ||
                    pipelineStage === "STAGE:SCORING" ||
                    pipelineStage === "DONE"
                  }
                />
                <PipelineStep
                  label="2. Drafting Kit"
                  active={pipelineStage === "STAGE:DRAFTING"}
                  done={pipelineStage === "STAGE:SCORING" || pipelineStage === "DONE"}
                />
                <PipelineStep
                  label="3. Critic Scoring"
                  active={pipelineStage === "STAGE:SCORING"}
                  done={pipelineStage === "DONE"}
                />
              </div>
            </div>

            {/* Publishing Kit History */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-3">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-studio-muted">
                <History className="h-3.5 w-3.5 text-studio-accent" />
                Publishing Kit History ({packagingRuns.length})
              </h3>
              {packagingRuns.length === 0 ? (
                <p className="text-xs text-studio-muted">No publishing kits generated yet.</p>
              ) : (
                <div className="space-y-2.5">
                  <div className="space-y-2">
                    {pagedHistory.items.map((run) => (
                      <div
                        key={run.id}
                        className={`group flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs transition ${
                          activeRun?.id === run.id
                            ? "border-studio-accent bg-studio-accent/10"
                            : "border-studio-border bg-studio-bg hover:border-studio-muted/50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveRun(run)}
                          className="min-w-0 flex-1 text-left focus:outline-none"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-studio-accent">{run.runType}</span>
                            {run.cacheHit && (
                              <span className="rounded bg-studio-emerald/15 px-1.5 py-0.5 text-[10px] text-studio-emerald">
                                CACHE
                              </span>
                            )}
                            {run.parentRunId && (
                              <span className="rounded bg-studio-pulse/15 px-1.5 py-0.5 text-[10px] text-studio-pulse">
                                CHILD
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-studio-muted">
                            <HydrationSafeDateTime value={run.createdAt} /> &bull; {run.totalTokens} tok
                          </p>
                        </button>
                        <button
                          type="button"
                          aria-label="Delete snapshot"
                          onClick={() => handleDeleteRun(run.id)}
                          className="rounded p-1 text-studio-muted opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-studio-rose/15 hover:text-studio-rose"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <PaginationBar
                    compact
                    page={pagedHistory.page}
                    totalPages={pagedHistory.totalPages}
                    totalItems={pagedHistory.totalItems}
                    startIndex={pagedHistory.startIndex}
                    endIndex={pagedHistory.endIndex}
                    onPageChange={setHistoryPage}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Active Publishing Kit Output */}
          <div className="lg:col-span-7 space-y-4">
            {activeRun?.publishingKit ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-studio-border bg-studio-surface px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded bg-studio-bg px-2 py-0.5 font-mono text-studio-ink">
                      {activeRun.modelUsed}
                    </span>
                    <span className="text-studio-muted">
                      {activeRun.totalTokens.toLocaleString()} tok &bull; {activeRun.latencyMs}ms
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-studio-emerald">
                      <Coins className="h-3.5 w-3.5" />
                      ${Number(activeRun.estimatedCostUsd ?? 0).toFixed(6)}
                    </span>
                  </div>

                  {activeRun.cacheHit && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-studio-emerald/40 bg-studio-emerald/15 px-2.5 py-0.5 text-[11px] font-semibold text-studio-emerald">
                      <Database className="h-3 w-3" />
                      X-Cache: HIT
                    </span>
                  )}
                </div>

                <StudioOutputCards
                  kit={activeRun.publishingKit}
                  regeneratingSection={regeneratingSection}
                  onRegenerateSection={handleRegenerateSection}
                />
              </>
            ) : (
              <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-studio-border bg-studio-surface/60 p-8 text-center space-y-3">
                <Sparkles className="h-8 w-8 text-studio-accent" />
                <h3 className="text-base font-bold text-studio-ink">Ready to Package Your Next Upload</h3>
                <p className="max-w-md text-xs text-studio-muted leading-relaxed">
                  Paste any YouTube video URL or transcript on the left and click{" "}
                  <strong>Generate Publishing Kit</strong> to get ranked titles, validated 00:00 chapters,
                  Shorts clip ranges, and social hooks.
                </p>
              </div>
            )}
          </div>
        </section>
      </main>

      <VersionDiffDrawer
        open={diffOpen}
        runs={packagingRuns}
        activeRun={activeRun}
        onClose={() => setDiffOpen(false)}
        onRestoreRun={(run) => {
          setActiveRun(run);
        }}
        onCherryPickSection={handleCherryPick}
      />

      <OnboardingTutorialModal
        open={tutorialOpen}
        youtubeChannelUrl={user?.youtubeChannelUrl ?? channel.youtubeUrl}
        channelTitle={channelSnapshot?.channelTitle || channel.title}
        saving={savingTutorial}
        onComplete={handleCompleteTutorial}
        onClose={() => setTutorialOpen(false)}
      />
    </StudioShell>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5">
      <p className="text-[11px] text-studio-muted">{label}</p>
      <p className="mt-0.5 font-mono text-sm font-bold text-studio-ink truncate">{value}</p>
    </div>
  );
}

function WorkspaceLinkCard({
  href,
  title,
  description,
  icon,
  badge,
}: {
  href: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  badge?: string;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col justify-between rounded-2xl border border-studio-border bg-studio-surface p-4 transition hover:border-studio-accent/60 hover:bg-studio-surface/80"
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-studio-border bg-studio-bg">
            {icon}
          </div>
          {badge ? (
            <span className="rounded border border-studio-amber/40 bg-studio-amber/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-studio-amber">
              {badge}
            </span>
          ) : (
            <ArrowRight className="h-3.5 w-3.5 text-studio-muted transition group-hover:translate-x-0.5 group-hover:text-studio-accent" />
          )}
        </div>
        <h3 className="text-xs font-bold text-studio-ink group-hover:text-studio-accent">{title}</h3>
        <p className="text-[11px] leading-relaxed text-studio-muted">{description}</p>
      </div>
    </Link>
  );
}

function PipelineStep({
  label,
  active,
  done,
}: {
  label: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-medium transition ${
        active
          ? "border-studio-pulse bg-studio-pulse/10 text-studio-pulse"
          : done
          ? "border-studio-emerald/40 bg-studio-emerald/10 text-studio-emerald"
          : "border-studio-border bg-studio-bg text-studio-muted"
      }`}
    >
      {active ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : done ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <span className="h-2 w-2 rounded-full bg-studio-muted/50 shrink-0" />
      )}
      <span className="truncate">{label}</span>
    </div>
  );
}
