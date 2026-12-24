"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Coins,
  Database,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Scissors,
  Send,
  Sparkles,
  Target,
  ThumbsUp,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingState } from "@/components/LoadingState";
import { StudioOutputCards } from "@/components/StudioOutputCards";
import { ThumbnailStudioPanel } from "@/components/ThumbnailStudioPanel";
import { YoutubePublishBetaPanel } from "@/components/YoutubePublishBetaPanel";
import { useAutoRefreshRequest } from "@/hooks/useAutoRefreshRequest";
import { api, getStoredToken } from "@/lib/api";
import {
  computeFormatMetrics,
  formatAvgDeltaPct,
  formatVideoDuration,
  getTitleLimitForVideo,
  hasLongSeoDescription,
  hasShortHashtag,
} from "@/lib/formatMetrics";
import {
  AiStatusResponse,
  ChannelVideoDto,
  GenerationRunResponse,
  ModifierType,
  ProjectResponse,
  SectionType,
  UserSummary,
} from "@/types/api";

const TONE_PRESETS = [
  "Hype, Entertaining & Gamer-Native",
  "Chill Gameplay & Commentary",
  "Competitive & Meta Breakdown",
  "Funny Highlights & Banter",
  "Authoritative & Engaging",
];

type PipelineStage = "IDLE" | "STAGE:EXTRACTING" | "STAGE:DRAFTING" | "STAGE:SCORING" | "DONE";

export default function VideoOptimizerPage() {
  const params = useParams<{ videoId: string }>();
  const router = useRouter();
  const videoId = params.videoId;

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [channel, setChannel] = useState<ProjectResponse | null>(null);
  const [video, setVideo] = useState<ChannelVideoDto | null>(null);
  const [formatAvgViews, setFormatAvgViews] = useState<number | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [activeRun, setActiveRun] = useState<GenerationRunResponse | null>(null);

  const [extraNotes, setExtraNotes] = useState("");
  const [tone, setTone] = useState("Hype, Entertaining & Gamer-Native");
  const [selectedModel, setSelectedModel] = useState("");

  const [running, setRunning] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>("IDLE");
  const [regeneratingSection, setRegeneratingSection] = useState<SectionType | null>(null);
  const [queueingShort, setQueueingShort] = useState(false);
  const [queuedShortMsg, setQueuedShortMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"studio" | "thumbnail" | "direct-publish">("studio");
  const [error, setError] = useState<string | null>(null);
  const autoRunRef = useRef(false);

  const runVideoOptimization = useCallback(
    async (
      proj: ProjectResponse,
      vid: ChannelVideoDto,
      notes: string,
      toneInput: string,
      modelInput: string
    ) => {
      setError(null);
      setRunning(true);
      setPipelineStage("STAGE:EXTRACTING");
      let completedRun = false;
      let streamError: string | null = null;
      try {
        const combinedNotes = [
          vid.shortVideo
            ? "Format: YouTube Short (vertical clip <= 60s — NO chapter timestamps)"
            : "Format: Long-Form Video",
          `Current Title: ${vid.title}`,
          vid.descriptionSnippet ? `Current Description: ${vid.descriptionSnippet}` : "",
          notes.trim() ? `Creator Context: ${notes.trim()}` : "",
        ]
          .filter(Boolean)
          .join("\n\n");

        const canonicalVideoUrl = vid.shortVideo
          ? `https://www.youtube.com/shorts/${vid.videoId}`
          : vid.url || `https://www.youtube.com/watch?v=${vid.videoId}`;

        await api.streamGenerate(
          {
            projectId: proj.id,
            mode: "YOUTUBE_URL",
            youtubeUrl: canonicalVideoUrl,
            rawContent: combinedNotes,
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
            onDone: (run) => {
              completedRun = true;
              setError(null);
              setPipelineStage("DONE");
              setActiveRun(run);
            },
            onError: (msg) => {
              streamError = msg;
            },
          }
        );

        if (!completedRun) {
          const runs = await api.listProjectRuns(proj.id).catch(() => []);
          const recovered = runs.find(
            (r) =>
              r.publishingKit != null &&
              r.inputPayload &&
              r.inputPayload.includes(vid.videoId)
          );
          if (recovered) {
            setError(null);
            setActiveRun(recovered);
            setPipelineStage("DONE");
          } else {
            setError(streamError || "No video suggestions were returned. Please click Regenerate Video Improvements.");
            setPipelineStage("IDLE");
          }
        }
      } catch (err) {
        const runs = await api.listProjectRuns(proj.id).catch(() => []);
        const recovered = runs.find(
          (r) =>
            r.publishingKit != null &&
            r.inputPayload &&
            r.inputPayload.includes(vid.videoId)
        );
        if (recovered) {
          setError(null);
          setActiveRun(recovered);
          setPipelineStage("DONE");
        } else {
          setError(err instanceof Error ? err.message : "Failed to generate video improvements");
          setPipelineStage("IDLE");
        }
      } finally {
        setRunning(false);
      }
    },
    []
  );

  useEffect(() => {
    autoRunRef.current = false;
    if (!getStoredToken()) {
      router.replace("/login");
      return;
    }

    const load = async () => {
      const [me, myChannel, videoDetails, ai] = await Promise.all([
        api.me(),
        api.getMyChannel(),
        api.getChannelVideo(videoId),
        api.getAiStatus(),
      ]);

      setUser(me);
      setChannel(myChannel);
      setVideo(videoDetails);
      setAiStatus(ai);
      setSelectedModel(ai.primaryModel);

      if (!myChannel) {
        router.replace("/dashboard");
        return;
      }

      setTone(myChannel.defaultTone);
      const runs = await api.listProjectRuns(myChannel.id);
      const snapRun = runs.find((r) => r.channelSnapshot != null);
      if (snapRun?.channelSnapshot?.videos?.length) {
        const sameFormat = snapRun.channelSnapshot.videos.filter(
          (v) => Boolean(v.shortVideo) === Boolean(videoDetails.shortVideo)
        );
        const fmtStats = computeFormatMetrics(
          sameFormat,
          videoDetails.shortVideo ? "short" : "long"
        );
        if (fmtStats.count > 0) {
          setFormatAvgViews(fmtStats.avgViews);
        }
      }
      const existing = runs.find(
        (r) =>
          r.publishingKit != null &&
          r.inputPayload &&
          r.inputPayload.includes(videoId)
      );

      if (existing) {
        setActiveRun(existing);
        setPipelineStage("DONE");
      } else if (!autoRunRef.current) {
        autoRunRef.current = true;
        setLoading(false);
        void runVideoOptimization(
          myChannel,
          videoDetails,
          "",
          myChannel.defaultTone,
          ai.primaryModel
        );
      }
    };

    load()
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load video details"))
      .finally(() => setLoading(false));
  }, [router, videoId, runVideoOptimization]);

  const refreshVideoRuns = useCallback(async () => {
    if (!channel || !video || running) return;
    try {
      const runs = await api.listProjectRuns(channel.id);
      const snapshotRun = runs.find((run) => run.channelSnapshot);
      if (snapshotRun?.channelSnapshot?.videos?.length) {
        const sameFormat = snapshotRun.channelSnapshot.videos.filter(
          (item) => Boolean(item.shortVideo) === Boolean(video.shortVideo)
        );
        const metrics = computeFormatMetrics(sameFormat, video.shortVideo ? "short" : "long");
        if (metrics.count > 0) setFormatAvgViews(metrics.avgViews);
      }
      const existing = runs.find(
        (run) =>
          run.publishingKit != null &&
          run.inputPayload &&
          run.inputPayload.includes(videoId)
      );
      if (existing) {
        setActiveRun(existing);
        setPipelineStage("DONE");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh video data");
    }
  }, [channel, video, running, videoId]);

  useAutoRefreshRequest(() => {
    return refreshVideoRuns();
  });

  const handleRegenerateSection = async (section: SectionType, modifier: ModifierType) => {
    if (!activeRun) return;
    setError(null);
    setRegeneratingSection(section);
    try {
      const child = await api.regenerateSection(activeRun.id, { section, modifier });
      setActiveRun(child);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Section regeneration failed");
    } finally {
      setRegeneratingSection(null);
    }
  };

  const handleQueueFutureShort = async () => {
    if (!video || video.shortVideo) return;
    setError(null);
    setQueuedShortMsg(null);
    setQueueingShort(true);
    try {
      const created = await api.createShortFromLongVideo({
        sourceVideoId: video.videoId,
        sourceVideoTitle: video.title,
        sourceThumbnailUrl: video.thumbnailUrl,
        sourceDurationSeconds: video.durationSeconds ?? 0,
        tone,
        autoCreated: false,
        regenerate: false,
      });
      setQueuedShortMsg(`Crisp future Short ready: "${created.shortTitle}" (${created.clipTimeRange})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to queue future Short");
    } finally {
      setQueueingShort(false);
    }
  };

  if (loading) {
    return <StudioLoadingState />;
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle={video?.title || `Video Optimizer`}
      pageSubtitle={`Video ID: ${videoId}`}
      backHref="/video-analytics"
      backLabel="Content Analytics"
      headerActions={
        <div className="flex flex-wrap items-center gap-2">
          {video && !video.shortVideo && (
            <button
              type="button"
              disabled={queueingShort}
              onClick={handleQueueFutureShort}
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-3 py-1.5 text-xs font-semibold text-studio-rose hover:bg-studio-rose/20 disabled:opacity-50"
            >
              {queueingShort ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Scissors className="h-3.5 w-3.5" />
              )}
              Create Future Short
            </button>
          )}
          {video?.url && (
            <a
              href={video.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-elevated px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-pulse"
            >
              <ExternalLink className="h-3.5 w-3.5 text-studio-pulse" />
              Open in YouTube
            </a>
          )}
        </div>
      }
    >
      <main className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
        {queuedShortMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-studio-emerald/40 bg-studio-emerald/10 px-4 py-3 text-xs text-studio-emerald">
            <span className="font-medium">{queuedShortMsg}</span>
            <Link href="/shorts-queue" className="font-semibold underline">
              View in Shorts Queue &rarr;
            </Link>
          </div>
        )}
        {/* Totally Separate Tab Switcher: AI Copy Studio vs Direct Publish (Beta) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap sm:inline-flex w-full sm:w-auto rounded-2xl border border-studio-border bg-studio-surface p-1 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("studio")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                activeTab === "studio"
                  ? "bg-studio-accent text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI Copy Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("thumbnail")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                activeTab === "thumbnail"
                  ? "bg-studio-pulse text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Recommended Thumbnail Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("direct-publish")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                activeTab === "direct-publish"
                  ? "bg-studio-amber text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>Direct Publish to YouTube</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                  activeTab === "direct-publish"
                    ? "bg-black/20 text-studio-accent-ink"
                    : "border border-studio-amber/40 bg-studio-amber/15 text-studio-amber"
                }`}
              >
                BETA
              </span>
            </button>
          </div>
        </div>

        {activeTab === "direct-publish" ? (
          <YoutubePublishBetaPanel
            initialVideo={video}
            suggestedKit={activeRun?.publishingKit ?? null}
          />
        ) : activeTab === "thumbnail" ? (
          <ThumbnailStudioPanel
            projectId={channel?.id}
            initialVideo={video}
            tone={tone}
            selectedModel={selectedModel}
          />
        ) : (
          <>
            {/* Recommended Thumbnail Quick Banner (links to separate Thumbnail Studio tab) */}
            {video && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-studio-pulse/35 bg-studio-surface px-5 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  {video.thumbnailUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      className="h-12 w-20 shrink-0 rounded-lg border border-studio-border object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-studio-ink">
                      {video.shortVideo
                        ? "Shorts Visual Hook & Cover Frame Audit"
                        : "Recommended Thumbnail Update & Generator"}
                    </p>
                    <p className="text-[11px] text-studio-muted">
                      {video.shortVideo
                        ? "Audit your vertical Short frame's focal contrast, text clutter, and first-3-second hook readability."
                        : "Audit this thumbnail's CTR legibility, see recommended visual changes, and generate 16:9 thumbnails for higher engagement."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("thumbnail")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-studio-pulse px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 shrink-0"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  Open Thumbnail Studio
                </button>
              </div>
            )}

            {/* Current Video Details vs Controls */}
        {video && (
          <section className="grid gap-5 lg:grid-cols-12 rounded-2xl border border-studio-border bg-studio-surface p-5">
            <div className="lg:col-span-7 flex flex-col sm:flex-row gap-4">
              {video.thumbnailUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={video.thumbnailUrl}
                  alt={video.title}
                  className="w-full sm:w-56 md:w-64 aspect-video sm:aspect-auto sm:h-36 shrink-0 rounded-xl border border-studio-border object-cover"
                />
              )}
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      video.shortVideo
                        ? "border border-studio-rose/40 bg-studio-rose/15 text-studio-rose"
                        : "border border-studio-accent/40 bg-studio-accent/15 text-studio-accent"
                    }`}
                  >
                    {video.shortVideo ? "YouTube Short (<60s Vertical)" : "Long-Form Video"}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-studio-border bg-studio-bg px-2.5 py-0.5 text-[11px] font-medium text-studio-muted">
                    Current YouTube Details
                  </span>
                </div>
                <h1 className="text-lg font-bold text-studio-ink leading-snug">{video.title}</h1>
                <div className="flex flex-wrap items-center gap-3 text-xs text-studio-muted font-mono">
                  <span className="inline-flex items-center gap-1 text-studio-ink">
                    <Eye className="h-3.5 w-3.5 text-studio-pulse" />
                    {video.views.toLocaleString()} views
                  </span>
                  {formatAvgViews !== null && formatAvgViews > 0 && (() => {
                    const delta = formatAvgDeltaPct(video.views, formatAvgViews);
                    const above = video.views >= formatAvgViews;
                    return (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] ${
                          above
                            ? "bg-studio-emerald/15 text-studio-emerald"
                            : "bg-studio-amber/15 text-studio-amber"
                        }`}
                      >
                        {above ? `+${delta}%` : `${delta}%`} vs {video.shortVideo ? "Short" : "Long"} avg
                      </span>
                    );
                  })()}
                  <span className="inline-flex items-center gap-1">
                    <ThumbsUp className="h-3.5 w-3.5 text-studio-accent" />
                    {video.ratingCount.toLocaleString()} (
                    {video.views > 0 ? ((video.ratingCount / video.views) * 100).toFixed(2) : "0.00"}%)
                  </span>
                  {(video.durationSeconds ?? 0) > 0 && (
                    <span className="rounded border border-studio-border bg-studio-bg px-1.5 py-0.5 text-[11px] text-studio-ink">
                      {formatVideoDuration(video.durationSeconds)}
                    </span>
                  )}
                  <span
                    className={
                      video.titleLength <= getTitleLimitForVideo(video)
                        ? "text-studio-emerald"
                        : "text-studio-amber"
                    }
                  >
                    {video.titleLength}/{getTitleLimitForVideo(video)}ch{" "}
                    {video.shortVideo ? "hook" : "title"}
                  </span>
                  {video.shortVideo ? (
                    <span className={hasShortHashtag(video) ? "text-studio-emerald" : "text-studio-amber"}>
                      {hasShortHashtag(video) ? "#shorts ✓" : "missing #shorts"}
                    </span>
                  ) : (
                    <span className={hasLongSeoDescription(video) ? "text-studio-emerald" : "text-studio-amber"}>
                      {hasLongSeoDescription(video) ? "SEO Desc ✓" : "thin SEO desc"}
                    </span>
                  )}
                  {(video.avgViewDurationSeconds ?? 0) > 0 && (
                    <span className="text-studio-pulse">
                      Avg watch: {formatVideoDuration(video.avgViewDurationSeconds)}
                      {video.shortVideo && (video.durationSeconds ?? 0) > 0
                        ? ` (${Math.round(((video.avgViewDurationSeconds ?? 0) / (video.durationSeconds ?? 1)) * 100)}% loop)`
                        : ""}
                    </span>
                  )}
                  {!video.shortVideo && (video.watchTimeMinutes ?? 0) > 0 && (
                    <span className="text-studio-emerald">
                      {Math.round(video.watchTimeMinutes ?? 0).toLocaleString()}m watch time
                    </span>
                  )}
                  {(video.commentsCount ?? 0) > 0 && (
                    <span>{(video.commentsCount ?? 0).toLocaleString()} comments</span>
                  )}
                  {(video.subscribersGained ?? 0) > 0 && (
                    <span className="text-studio-emerald">+{video.subscribersGained} subs</span>
                  )}
                  {video.publishedAt && <span>{video.publishedAt.slice(0, 10)}</span>}
                  {video.hasCaptions && (
                    <span className="rounded-full border border-studio-emerald/40 bg-studio-emerald/15 px-2 py-0.5 text-[10px] font-semibold text-studio-emerald">
                      Captions Extracted
                    </span>
                  )}
                </div>
                <div className="rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-muted">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-studio-ink">
                      {video.shortVideo ? "Current Shorts Caption & Hashtags" : "Current Description"}
                    </span>
                    {video.descriptionSnippet && (
                      <CopyButton text={video.descriptionSnippet} label="Copy Current" />
                    )}
                  </div>
                  <p className="line-clamp-3 leading-relaxed">
                    {video.descriptionSnippet ||
                      (video.shortVideo
                        ? "No Shorts caption found — keep captions punchy with #shorts and a Related Video link."
                        : "No public description found on YouTube — see suggested SEO description below.")}
                  </p>
                </div>
                {video.transcriptPreview && (
                  <div className="rounded-xl border border-studio-pulse/30 bg-studio-bg p-3 text-xs text-studio-muted">
                    <span className="font-semibold text-studio-pulse block mb-1">
                      {video.shortVideo
                        ? "Captions Preview (Powers Shorts Hook & Caption SEO)"
                        : "Timestamped Captions Preview (Powers AI Chapters & Shorts)"}
                    </span>
                    <p className="line-clamp-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                      {video.transcriptPreview}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Re-analyze Controls */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-3 rounded-xl border border-studio-border bg-studio-bg p-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-studio-ink">
                    Customize &amp; Re-Analyze Suggestions
                  </span>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="rounded-lg border border-studio-border bg-studio-surface px-2 py-1 text-[11px] text-studio-ink focus:outline-none"
                  >
                    {(aiStatus?.models ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  rows={2}
                  value={extraNotes}
                  onChange={(e) => setExtraNotes(e.target.value)}
                  placeholder="Optional: paste transcript highlights or goal (e.g. 'focus on clutch rounds, boost CTR')..."
                  className="w-full rounded-xl border border-studio-border bg-studio-surface p-2.5 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none resize-none"
                />

                <div className="flex flex-wrap gap-1.5">
                  {TONE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTone(preset)}
                      className={`rounded-md border px-2 py-0.5 text-[10px] transition ${
                        tone === preset
                          ? "border-studio-accent bg-studio-accent/15 text-studio-accent"
                          : "border-studio-border bg-studio-surface text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={running || !channel}
                onClick={() =>
                  channel &&
                  video &&
                  runVideoOptimization(channel, video, extraNotes, tone, selectedModel)
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
              >
                {running ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Generating Updated Metadata...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Regenerate Video Improvements</span>
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {/* Video-Level Areas of Improvement — How to Improve Reach */}
        {video && (
          <section className="rounded-2xl border border-studio-amber/35 bg-studio-surface p-5 space-y-3">
            <h2 className="text-sm font-bold text-studio-ink inline-flex items-center gap-2">
              <Target className="h-4 w-4 text-studio-amber" />
              Areas of Improvement &mdash; How to Improve This Video&apos;s Reach
            </h2>
            <div className="grid gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-1">
                <p className="font-semibold text-studio-ink">1. Mobile Feed Title Hook</p>
                <p className="text-studio-muted">
                  {(() => {
                    const limit = getTitleLimitForVideo(video);
                    return video.titleLength > limit
                      ? `Currently ${video.titleLength}ch (>${limit}ch truncates on mobile). Copy one of the concise ranked SEO titles below so full curiosity shows.`
                      : `At ${video.titleLength}ch your length fits mobile (<=${limit}ch), so focus on testing a stronger curiosity gap + payoff in Title #1 below.`;
                  })()}
                </p>
              </div>
              <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-1">
                <p className="font-semibold text-studio-ink">
                  {video.shortVideo ? "2. Shorts Caption & #shorts Discovery" : "2. Search & Chapter Discovery"}
                </p>
                <p className="text-studio-muted">
                  {video.shortVideo
                    ? "YouTube Shorts do not use 00:00 chapter timestamps. Keep a punchy 1–2 line caption with #shorts and topic hashtags below."
                    : video.descriptionSnippet && video.descriptionSnippet.includes("00:00")
                    ? "Description snippet detected — pair with 10+ high-intent SEO tags below to capture Google & YouTube Search impressions."
                    : "Missing structured 00:00 chapters or rich summary. Copy the Validated Chapters & SEO Description below to unlock Search key-moment reach."}
                </p>
              </div>
              <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-1">
                <p className="font-semibold text-studio-ink">
                  {video.shortVideo ? "3. First-Frame Hook & Related Video" : "3. Thumbnail CTR & Shorts Funnel"}
                </p>
                <p className="text-studio-muted">
                  {video.shortVideo ? (
                    <>
                      Focus on the first 1.5s visual hook and seamless loop replay, link a Related Long-Form Video in YouTube Studio, and polish cover framing in the{" "}
                      <button
                        type="button"
                        onClick={() => setActiveTab("thumbnail")}
                        className="font-semibold text-studio-pulse hover:underline"
                      >
                        Thumbnail Studio tab
                      </button>
                      .
                    </>
                  ) : (
                    <>
                      Use the separate{" "}
                      <button
                        type="button"
                        onClick={() => setActiveTab("thumbnail")}
                        className="font-semibold text-studio-pulse hover:underline"
                      >
                        Thumbnail Studio tab
                      </button>{" "}
                      for 2&ndash;4 word non-redundant thumbnail upgrades, and post the 2 Shorts clip timestamps below linked back to this video.
                    </>
                  )}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Live Stepper */}
        {running && (
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <StepPill
              label="1. Extracting Video Context"
              active={pipelineStage === "STAGE:EXTRACTING"}
              done={pipelineStage === "STAGE:DRAFTING" || pipelineStage === "STAGE:SCORING" || pipelineStage === "DONE"}
            />
            <StepPill
              label="2. Drafting SEO Updates"
              active={pipelineStage === "STAGE:DRAFTING"}
              done={pipelineStage === "STAGE:SCORING" || pipelineStage === "DONE"}
            />
            <StepPill
              label="3. Critic Scoring Titles"
              active={pipelineStage === "STAGE:SCORING"}
              done={pipelineStage === "DONE"}
            />
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
            {error}
          </div>
        )}

        {/* Copy-Ready Suggestions */}
        {activeRun && activeRun.publishingKit && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-studio-accent/35 bg-studio-surface px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-studio-accent" />
                <span className="text-sm font-semibold text-studio-ink">
                  Suggested Updates Ready to Copy into YouTube Studio
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-mono text-studio-muted">
                  {activeRun.modelUsed} &bull; {activeRun.totalTokens.toLocaleString()} tok &bull;{" "}
                  {activeRun.latencyMs}ms
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-studio-emerald">
                  <Coins className="h-3.5 w-3.5" />
                  ${Number(activeRun.estimatedCostUsd ?? 0).toFixed(6)}
                </span>
                {activeRun.cacheHit && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-studio-emerald/40 bg-studio-emerald/15 px-2.5 py-0.5 text-[11px] font-semibold text-studio-emerald">
                    <Database className="h-3 w-3" />
                    CACHE HIT
                  </span>
                )}
              </div>
            </div>

            {activeRun.extractedContext && (
              <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
                    Extracted Video Topic &amp; Key Insights
                  </h2>
                  {activeRun.publishingKit.seoTitles?.[0]?.title && (
                    <CopyButton
                      text={activeRun.publishingKit.seoTitles[0].title}
                      label="Copy Top Suggested Title"
                    />
                  )}
                </div>
                <p className="text-sm font-medium text-studio-ink">
                  {activeRun.extractedContext.coreTopic}
                </p>
                {activeRun.extractedContext.keyFacts?.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-studio-muted space-y-0.5">
                    {activeRun.extractedContext.keyFacts.map((fact, idx) => (
                      <li key={idx}>{fact}</li>
                    ))}
                  </ul>
                )}
                {activeRun.extractedContext.entities?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeRun.extractedContext.entities.map((ent, idx) => (
                      <span
                        key={`${ent}-${idx}`}
                        className="rounded-full border border-studio-border bg-studio-bg px-2.5 py-0.5 text-[11px] text-studio-muted"
                      >
                        {ent}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}

            <StudioOutputCards
              kit={activeRun.publishingKit}
              isShortVideo={Boolean(video?.shortVideo)}
              regeneratingSection={regeneratingSection}
              onRegenerateSection={handleRegenerateSection}
            />
          </div>
        )}
          </>
        )}
      </main>
    </StudioShell>
  );
}

function StepPill({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  return (
    <div
      className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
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
