"use client";

import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Coins,
  Database,
  FileText,
  GitCompare,
  History,
  Image as ImageIcon,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  Youtube,
  Zap,
} from "lucide-react";
import { ChannelAnalyticsDashboard } from "@/components/ChannelAnalyticsDashboard";
import { ChannelAuditCard } from "@/components/ChannelAuditCard";
import { PaginationBar } from "@/components/PaginationBar";
import { StudioShell } from "@/components/StudioShell";
import { StudioOutputCards } from "@/components/StudioOutputCards";
import { VersionDiffDrawer } from "@/components/VersionDiffDrawer";
import { api, getStoredToken } from "@/lib/api";
import { paginateItems } from "@/lib/pagination";
import {
  AiStatusResponse,
  ChannelSnapshotDto,
  ChannelVideoDto,
  GenerationRunResponse,
  ModifierType,
  ProjectResponse,
  PublishingKitDto,
  SectionType,
  SourceType,
  UserSummary,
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

export default function ChannelDashboardPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [channel, setChannel] = useState<ProjectResponse | null>(null);
  const [runs, setRuns] = useState<GenerationRunResponse[]>([]);
  const [activeRun, setActiveRun] = useState<GenerationRunResponse | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);

  // Connect / switch channel input
  const [connectUrl, setConnectUrl] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [editingChannelUrl, setEditingChannelUrl] = useState(false);

  // Studio inputs
  const [mode, setMode] = useState<SourceType>("CHANNEL_AUDIT");
  const [rawContent, setRawContent] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [mediaClip, setMediaClip] = useState<File | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [thumbPreview, setThumbPreview] = useState<string | null>(null);
  const [titleCandidates, setTitleCandidates] = useState<[string, string, string]>(["", "", ""]);
  const [tone, setTone] = useState("Hype, Entertaining & Gamer-Native");
  const [selectedModel, setSelectedModel] = useState("");

  // Execution & analytics
  const [running, setRunning] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>("IDLE");
  const [regeneratingSection, setRegeneratingSection] = useState<SectionType | null>(null);
  const [diffOpen, setDiffOpen] = useState(false);
  const [channelSnapshot, setChannelSnapshot] = useState<ChannelSnapshotDto | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [rightView, setRightView] = useState<"analytics" | "audit" | "kit">("analytics");
  const [historyPage, setHistoryPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const autoFetchedRef = useRef(false);

  const pagedHistory = paginateItems(runs, historyPage, 5);

  const fetchSnapshot = useCallback(async (projId: string, url?: string) => {
    setLoadingSnapshot(true);
    try {
      const snap = await api.getChannelAnalytics(projId, url);
      setChannelSnapshot(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch channel videos");
    } finally {
      setLoadingSnapshot(false);
    }
  }, []);

  const runChannelAudit = useCallback(
    async (
      proj: ProjectResponse,
      url: string,
      notes: string,
      toneInput: string,
      modelInput: string
    ) => {
      setError(null);
      setRunning(true);
      setPipelineStage("STAGE:EXTRACTING");
      try {
        await api.streamGenerate(
          {
            projectId: proj.id,
            mode: "CHANNEL_AUDIT",
            rawContent: notes.trim() || undefined,
            youtubeUrl: url.trim() || undefined,
            tone: toneInput,
            model: modelInput || undefined,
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
              if (run.channelSnapshot) setChannelSnapshot(run.channelSnapshot);
              if (run.channelAudit) setRightView("audit");
              setRuns(await api.listProjectRuns(proj.id));
            },
            onError: (msg) => {
              setError(msg);
              setPipelineStage("IDLE");
            },
          }
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Channel analysis failed");
        setPipelineStage("IDLE");
      } finally {
        setRunning(false);
      }
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    const [me, myChannel, ai] = await Promise.all([
      api.me(),
      api.getMyChannel(),
      api.getAiStatus(),
    ]);
    setUser(me);
    setChannel(myChannel);
    setAiStatus(ai);
    setSelectedModel(ai.primaryModel);

    if (myChannel) {
      setTone(myChannel.defaultTone);
      if (myChannel.youtubeUrl) {
        setYoutubeUrl(myChannel.youtubeUrl);
        setConnectUrl(myChannel.youtubeUrl);
      }
      const runList = await api.listProjectRuns(myChannel.id);
      setRuns(runList);
      setActiveRun(runList[0] ?? null);

      const snapRun = runList.find((r) => r.channelSnapshot != null);
      if (snapRun?.channelSnapshot) {
        setChannelSnapshot(snapRun.channelSnapshot);
      }
      if (myChannel.youtubeUrl && !autoFetchedRef.current) {
        autoFetchedRef.current = true;
        void fetchSnapshot(myChannel.id, myChannel.youtubeUrl);
      }

      if (runList[0]?.publishingKit && !runList[0]?.channelAudit) {
        setRightView("kit");
      } else {
        setRightView("analytics");
      }
    }
  }, [fetchSnapshot]);

  useEffect(() => {
    if (!getStoredToken()) {
      router.replace("/login");
      return;
    }
    loadWorkspace()
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load channel workspace"))
      .finally(() => setLoading(false));
  }, [router, loadWorkspace]);

  const handleConnectChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!connectUrl.trim()) return;
    setError(null);
    setConnecting(true);
    try {
      const updated = await api.connectMyChannel({
        channelUrl: connectUrl.trim(),
        tone,
      });
      setChannel(updated);
      setEditingChannelUrl(false);
      setMode("CHANNEL_AUDIT");
      setYoutubeUrl(updated.youtubeUrl ?? connectUrl.trim());
      setRightView("analytics");
      const [runList] = await Promise.all([
        api.listProjectRuns(updated.id),
        fetchSnapshot(updated.id, updated.youtubeUrl ?? connectUrl.trim()),
      ]);
      setRuns(runList);
      setActiveRun(runList[0] ?? null);

      // Automatically run AI Growth Audit on newly connected channel
      if (updated.youtubeUrl) {
        void runChannelAudit(
          updated,
          updated.youtubeUrl,
          rawContent,
          updated.defaultTone,
          selectedModel || aiStatus?.primaryModel || ""
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to connect YouTube channel");
    } finally {
      setConnecting(false);
    }
  };

  const handleThumbUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setThumbFile(file);
    setThumbPreview(file ? URL.createObjectURL(file) : null);
  };

  const handleRunStudio = async () => {
    if (!channel) return;
    setError(null);
    setRunning(true);

    try {
      if (mode === "THUMBNAIL") {
        if (!thumbFile) throw new Error("Upload a PNG, JPG, or WEBP thumbnail image first.");
        const candidates = titleCandidates.filter((t) => t.trim().length > 0);
        if (candidates.length === 0) {
          throw new Error("Enter at least 1 title candidate to critique alongside your thumbnail.");
        }
        setPipelineStage("STAGE:SCORING");
        const result = await api.critiqueThumbnail({
          projectId: channel.id,
          image: thumbFile,
          titleCandidates: candidates,
          tone,
          model: selectedModel || undefined,
        });
        setPipelineStage("DONE");
        setActiveRun(result);
        setRightView("kit");
        setRuns(await api.listProjectRuns(channel.id));
        return;
      }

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
        setRightView("kit");
        setRuns(await api.listProjectRuns(channel.id));
        return;
      }

      setPipelineStage("STAGE:EXTRACTING");
      await api.streamGenerate(
        {
          projectId: channel.id,
          mode,
          rawContent: rawContent.trim() || undefined,
          youtubeUrl:
            (mode === "CHANNEL_AUDIT"
              ? youtubeUrl.trim() || channel.youtubeUrl || undefined
              : youtubeUrl.trim() || undefined),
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
            if (run.channelSnapshot) setChannelSnapshot(run.channelSnapshot);
            if (run.channelAudit) setRightView("audit");
            else if (run.publishingKit) setRightView("kit");
            setRuns(await api.listProjectRuns(channel.id));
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
      setRuns(await api.listProjectRuns(channel.id));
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

  const handlePackageVideo = (video: ChannelVideoDto) => {
    setMode("YOUTUBE_URL");
    setYoutubeUrl(video.url);
    setRawContent(video.title + (video.descriptionSnippet ? "\n\n" + video.descriptionSnippet : ""));
    setRightView("kit");
  };

  const handleDeleteRun = async (runId: string) => {
    if (!channel) return;
    await api.deleteRun(runId);
    const updated = await api.listProjectRuns(channel.id);
    setRuns(updated);
    if (activeRun?.id === runId) {
      setActiveRun(updated[0] ?? null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-studio-bg flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-studio-accent" />
      </div>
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
      >
        <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center p-4">
          <div className="w-full rounded-2xl border border-studio-border bg-studio-surface p-8 shadow-xl space-y-6">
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
              Paste your YouTube channel link below. StudioPulse fetches your recent video catalog,
              builds interactive performance graphs, and generates personalized AI recommendations to
              boost clicks, comments, and subscriber engagement.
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
                    <span>Fetching Channel &amp; Videos...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Connect Channel &amp; Open Analytics</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </main>
      </StudioShell>
    );
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      splitScroll
      pageTitle={channelSnapshot?.channelTitle || channel.title}
      pageSubtitle={
        channelSnapshot?.subscriberText
          ? `${channelSnapshot.subscriberText}${channel.youtubeUrl ? ` • ${channel.youtubeUrl}` : ""}`
          : channel.youtubeUrl || undefined
      }
      headerActions={
        <>
          {editingChannelUrl ? (
            <form onSubmit={handleConnectChannel} className="flex items-center gap-2">
              <input
                type="text"
                required
                value={connectUrl}
                onChange={(e) => setConnectUrl(e.target.value)}
                placeholder="https://www.youtube.com/@handle"
                className="w-56 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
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
              <RefreshCw className="h-3.5 w-3.5" />
              Switch Channel
            </button>
          )}

          <button
            type="button"
            disabled={runs.length < 1}
            onClick={() => setDiffOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-elevated px-3.5 py-1.5 text-xs font-semibold text-studio-ink hover:border-studio-pulse/60 disabled:opacity-40"
          >
            <GitCompare className="h-3.5 w-3.5 text-studio-pulse" />
            Version Diff ({runs.length})
          </button>
        </>
      }
    >
      {/* Main Single-Channel Studio */}
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 gap-6 px-4 sm:px-6 py-4 sm:py-5 lg:h-full lg:min-h-0 lg:grid-cols-12 lg:overflow-hidden">
        {/* Left Pane: Studio Controls */}
        <div className="lg:col-span-5 space-y-5 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-2xl border border-studio-border bg-studio-surface p-1.5">
            <button
              type="button"
              onClick={() => setMode("CHANNEL_AUDIT")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                mode === "CHANNEL_AUDIT"
                  ? "bg-studio-accent text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
              Channel Audit
            </button>
            <button
              type="button"
              onClick={() => setMode("YOUTUBE_URL")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                mode === "YOUTUBE_URL"
                  ? "bg-studio-accent text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <Youtube className="h-3.5 w-3.5" />
              Video URL
            </button>
            <button
              type="button"
              onClick={() => setMode("TEXT")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                mode === "TEXT"
                  ? "bg-studio-accent text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Transcript
            </button>
            <button
              type="button"
              onClick={() => setMode("THUMBNAIL")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                mode === "THUMBNAIL"
                  ? "bg-studio-accent text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Thumb Critic
            </button>
          </div>

          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
            {mode === "CHANNEL_AUDIT" && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    Connected Channel
                  </label>
                  <input
                    type="text"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="https://www.youtube.com/@yourchannel"
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink focus:border-studio-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    Channel Goals / Game Niche Notes (Optional)
                  </label>
                  <textarea
                    rows={4}
                    value={rawContent}
                    onChange={(e) => setRawContent(e.target.value)}
                    placeholder="e.g., Gaming channel focused on FPS & ranked highlights — want more comments, CTR, and Shorts-to-long-form engagement..."
                    className="w-full rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                </div>
              </>
            )}

            {mode === "TEXT" && (
              <>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
                    Raw Transcript or Video Notes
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
                  rows={8}
                  value={rawContent}
                  onChange={(e) => setRawContent(e.target.value)}
                  placeholder="Paste your video transcript, timestamps, or rough outline..."
                  className="w-full rounded-xl border border-studio-border bg-studio-bg p-3.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none leading-relaxed"
                />
              </>
            )}

            {mode === "YOUTUBE_URL" && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    YouTube Video URL *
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
                    <Upload className="h-4 w-4 text-studio-accent" />
                    <span>{mediaClip ? mediaClip.name : "Upload MP3/MP4/WAV clip (optional)"}</span>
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
                    rows={4}
                    value={rawContent}
                    onChange={(e) => setRawContent(e.target.value)}
                    placeholder="Add extra context or timestamps..."
                    className="w-full rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                </div>
              </>
            )}

            {mode === "THUMBNAIL" && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    Draft Thumbnail Image (PNG / JPG / WEBP) *
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-studio-border bg-studio-bg p-4 text-xs text-studio-muted hover:border-studio-pulse hover:text-studio-ink">
                    {thumbPreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumbPreview}
                        alt="Thumbnail preview"
                        className="max-h-44 rounded-lg object-contain"
                      />
                    ) : (
                      <>
                        <Upload className="h-6 w-6 text-studio-pulse" />
                        <span>Click to upload draft thumbnail</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleThumbUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted">
                    Up to 3 Title Candidates *
                  </label>
                  {titleCandidates.map((val, idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={val}
                      onChange={(e) => {
                        const next: [string, string, string] = [...titleCandidates] as [
                          string,
                          string,
                          string,
                        ];
                        next[idx] = e.target.value;
                        setTitleCandidates(next);
                      }}
                      placeholder={`Title Candidate #${idx + 1}${idx === 0 ? " (required)" : " (optional)"}`}
                      className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                    />
                  ))}
                </div>
              </>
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
                  <span>
                    {mode === "THUMBNAIL"
                      ? "Run Vision Packaging Critic"
                      : mode === "CHANNEL_AUDIT"
                      ? "Analyze Channel & Boost Engagement"
                      : "Run Extractor → Strategist → Critic"}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Live Pipeline Stepper */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
              Live Pipeline Stepper
            </p>
            <div className="grid grid-cols-3 gap-2">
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

          {/* Snapshots */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-3">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-studio-muted">
              <History className="h-3.5 w-3.5 text-studio-accent" />
              Channel History ({runs.length})
            </h3>
            {runs.length === 0 ? (
              <p className="text-xs text-studio-muted">No AI audits or packaging runs yet.</p>
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-2">
                  {pagedHistory.items.map((run) => (
                    <div
                      key={run.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setActiveRun(run);
                        if (run.channelSnapshot) setChannelSnapshot(run.channelSnapshot);
                        if (run.channelAudit) setRightView("audit");
                        else if (run.publishingKit) setRightView("kit");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setActiveRun(run);
                          if (run.channelSnapshot) setChannelSnapshot(run.channelSnapshot);
                          if (run.channelAudit) setRightView("audit");
                          else if (run.publishingKit) setRightView("kit");
                        }
                      }}
                      className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-xs transition ${
                      activeRun?.id === run.id
                        ? "border-studio-accent bg-studio-accent/10"
                        : "border-studio-border bg-studio-bg hover:border-studio-muted/50"
                    }`}
                  >
                    <div className="min-w-0">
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
                        {new Date(run.createdAt).toLocaleString()} &bull; {run.totalTokens} tok
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteRun(run.id);
                      }}
                      className="rounded p-1 text-studio-muted opacity-0 group-hover:opacity-100 hover:bg-studio-rose/15 hover:text-studio-rose"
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

        {/* Right Pane: Analytics & Graphs | AI Audit | Publishing Kit */}
        <div className="lg:col-span-7 space-y-4 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-studio-border bg-studio-surface p-1 gap-1">
              <button
                type="button"
                onClick={() => setRightView("analytics")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  rightView === "analytics"
                    ? "bg-studio-accent text-studio-accent-ink"
                    : "text-studio-muted hover:text-studio-ink"
                }`}
              >
                Analytics &amp; Videos{channelSnapshot ? ` (${channelSnapshot.videoCount})` : ""}
              </button>
              {activeRun?.channelAudit && (
                <button
                  type="button"
                  onClick={() => setRightView("audit")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightView === "audit"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  AI Growth Audit
                </button>
              )}
              {activeRun?.publishingKit && (
                <button
                  type="button"
                  onClick={() => setRightView("kit")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightView === "kit"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  Publishing Kit
                </button>
              )}
            </div>
          </div>

          {rightView === "analytics" && loadingSnapshot && !channelSnapshot && (
            <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-studio-border bg-studio-surface p-8 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-studio-accent mb-3" />
              <p className="text-sm text-studio-muted">
                Fetching your channel videos and building analytics graphs...
              </p>
            </div>
          )}

          {rightView === "analytics" && channelSnapshot && (
            <ChannelAnalyticsDashboard
              snapshot={channelSnapshot}
              refreshing={loadingSnapshot}
              onRefresh={() => fetchSnapshot(channel.id, channel.youtubeUrl || youtubeUrl || undefined)}
              onPackageVideo={handlePackageVideo}
            />
          )}

          {rightView === "analytics" && !channelSnapshot && !loadingSnapshot && (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-studio-border bg-studio-surface/50 p-8 text-center">
              <Zap className="h-9 w-9 text-studio-accent mb-3" />
              <h2 className="text-lg font-semibold text-studio-ink">Channel Connected</h2>
              <p className="mt-1 max-w-md text-sm text-studio-muted">
                Click Refresh or run Analyze Channel on the left to load your video catalog,
                performance graphs, and engagement audit.
              </p>
            </div>
          )}

          {activeRun && (rightView === "audit" || rightView === "kit") && (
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

              {rightView === "audit" && activeRun.channelAudit && (
                <ChannelAuditCard audit={activeRun.channelAudit} />
              )}

              {rightView === "kit" && activeRun.publishingKit && (
                <StudioOutputCards
                  kit={activeRun.publishingKit}
                  regeneratingSection={regeneratingSection}
                  onRegenerateSection={handleRegenerateSection}
                />
              )}
            </>
          )}
        </div>
      </div>

      <VersionDiffDrawer
        open={diffOpen}
        runs={runs}
        activeRun={activeRun}
        onClose={() => setDiffOpen(false)}
        onRestoreRun={(run) => {
          setActiveRun(run);
          if (run.channelAudit) setRightView("audit");
          else if (run.publishingKit) setRightView("kit");
        }}
        onCherryPickSection={handleCherryPick}
      />
    </StudioShell>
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
