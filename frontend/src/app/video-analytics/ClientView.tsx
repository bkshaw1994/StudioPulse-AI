"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Eye,
  Film,
  Flame,
  Image as ImageIcon,
  Instagram,
  Loader2,
  Scissors,
  Search,
  Sparkles,
  Target,
  ThumbsUp,
  TrendingUp,
  Wand2,
} from "lucide-react";
import { ChannelDiagnosticsGrid } from "@/components/ChannelDiagnosticsGrid";
import { GraphRangeButtons } from "@/components/GraphRangeButtons";
import { MetricSummaryGrid } from "@/components/MetricSummaryGrid";
import { PaginationBar } from "@/components/PaginationBar";
import { PlatformConnectPrompt } from "@/components/PlatformConnectPrompt";
import { PlatformTabs } from "@/components/PlatformTabs";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { StudioShell } from "@/components/StudioShell";
import { DataLoadingState, StudioLoadingState } from "@/components/LoadingState";
import { useAutoRefreshRequest } from "@/hooks/useAutoRefreshRequest";
import { api } from "@/lib/api";
import {
  computeFormatMetrics,
  formatAvgDeltaPct,
  formatVideoDuration,
  getTitleLimitForVideo,
  hasLongSeoDescription,
  hasShortHashtag,
  videoNeedsOptimization,
  type FormatMetrics,
} from "@/lib/formatMetrics";
import {
  filterVideosByDateRange,
  getGraphDateRangeLabel,
  type GraphDateRange,
} from "@/lib/graphDateRange";
import { paginateItems } from "@/lib/pagination";
import {
  buildInstagramChannelSnapshot,
  buildInstagramImprovementDiagnostics,
  cleanInstagramHandle,
  instagramUsesPlayMetrics,
} from "@/lib/instagramAnalytics";
import { getPlatformUiMeta, type CreatorPlatform } from "@/lib/platformConfig";
import { safeHttpUrl } from "@/lib/safeUrl";
import { useAppDispatch } from "@/store/hooks";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";
import { refreshProjectRuns, upsertRun } from "@/store/workspaceSlice";
import {
  ChannelVideoDto,
  GenerationRunResponse,
  InstagramConnectionStatusResponse,
  InstagramOverviewResponse,
} from "@/types/api";

type SortKey = "newest" | "most_viewed" | "least_viewed" | "most_engaged" | "highest_rate";
type FilterMode = "all" | "needs_improvement" | "outperforming";
type SectionView = "both" | "long" | "short";

export default function VideoAnalyticsPage() {
  const dispatch = useAppDispatch();
  const {
    user,
    channel,
    snapshot,
    instagramStatus,
    instagramOverview,
    loadingInstagram,
    runs,
    aiStatus,
    loading,
    error: workspaceError,
  } = useStudioWorkspace();

  const latestAuditFromRuns = useMemo(
    () => runs.find((r) => r.channelAudit != null) ?? null,
    [runs]
  );
  const [generatedAuditRun, setGeneratedAuditRun] = useState<GenerationRunResponse | null>(null);
  const auditRun = generatedAuditRun ?? latestAuditFromRuns;

  const [runningReachPlan, setRunningReachPlan] = useState(false);
  const [creatingShortId, setCreatingShortId] = useState<string | null>(null);
  const [queuedVideoIds, setQueuedVideoIds] = useState<Record<string, boolean>>({});
  const [shortQueueMessage, setShortQueueMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [platform, setPlatform] = useState<CreatorPlatform>("youtube");
  const error = localError ?? workspaceError;

  const [searchQuery, setSearchQuery] = useState("");
  const [sectionView, setSectionView] = useState<SectionView>("both");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [sortBy, setSortBy] = useState<SortKey>("newest");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#instagram") {
      setPlatform("instagram");
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    api
      .listQueuedShorts()
      .then((items) => {
        const next: Record<string, boolean> = {};
        for (const item of items) {
          next[item.sourceVideoId] = true;
        }
        setQueuedVideoIds(next);
      })
      .catch(() => {
        // optional shorts queue badges
      });
  }, [user]);

  const refreshQueuedVideos = useCallback(async () => {
    if (!user) return;
    try {
      const items = await api.listQueuedShorts();
      const next: Record<string, boolean> = {};
      for (const item of items) {
        next[item.sourceVideoId] = true;
      }
      setQueuedVideoIds(next);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to refresh queued Shorts");
    }
  }, [user]);

  useAutoRefreshRequest(() => {
    return refreshQueuedVideos();
  });

  const handleCreateFutureShort = useCallback(
    async (video: ChannelVideoDto) => {
      setLocalError(null);
      setShortQueueMessage(null);
      setCreatingShortId(video.videoId);
      try {
        const created = await api.createShortFromLongVideo({
          sourceVideoId: video.videoId,
          sourceVideoTitle: video.title,
          sourceThumbnailUrl: video.thumbnailUrl,
          sourceDurationSeconds: video.durationSeconds ?? 0,
          tone: channel?.defaultTone,
          autoCreated: false,
          regenerate: Boolean(queuedVideoIds[video.videoId]),
        });
        setQueuedVideoIds((prev) => ({ ...prev, [video.videoId]: true }));
        setShortQueueMessage(
          `Future Short ready: "${created.shortTitle}" (${created.clipTimeRange})`
        );
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : "Failed to create future Short");
      } finally {
        setCreatingShortId(null);
      }
    },
    [channel?.defaultTone, queuedVideoIds]
  );

  const videos = useMemo(() => snapshot?.videos ?? [], [snapshot]);
  const [graphRange, setGraphRange] = useState<GraphDateRange>("all");
  const rawLongVideos = useMemo(() => videos.filter((v) => !v.shortVideo), [videos]);
  const rawShortVideos = useMemo(() => videos.filter((v) => v.shortVideo), [videos]);

  const longMetrics = useMemo(
    () => computeFormatMetrics(rawLongVideos, "long"),
    [rawLongVideos]
  );
  const shortMetrics = useMemo(
    () => computeFormatMetrics(rawShortVideos, "short"),
    [rawShortVideos]
  );

  const scopedVideos = useMemo(() => {
    if (sectionView === "long") return rawLongVideos;
    if (sectionView === "short") return rawShortVideos;
    return videos;
  }, [sectionView, rawLongVideos, rawShortVideos, videos]);

  const activeFormatMetrics = useMemo(() => {
    if (sectionView === "long") return longMetrics;
    if (sectionView === "short") return shortMetrics;
    return null;
  }, [sectionView, longMetrics, shortMetrics]);

  const stats = useMemo(() => {
    if (activeFormatMetrics) {
      return {
        outperformingCount: activeFormatMetrics.outperformingCount,
        needsWorkCount: activeFormatMetrics.needsOptimizationCount,
        avgEngagementPct: activeFormatMetrics.avgEngagementPct,
        truncatedTitles: activeFormatMetrics.truncatedTitlesCount,
        topPerformer: activeFormatMetrics.topPerformer,
        lowestPerformer: activeFormatMetrics.lowestPerformer,
      };
    }

    const totalRatings = videos.reduce((acc, v) => acc + v.ratingCount, 0);
    const totalViews = videos.reduce((acc, v) => acc + v.views, 0);
    const avgEng = totalViews > 0 ? Math.round((totalRatings / totalViews) * 10000) / 100 : 0;
    const sortedByViews = [...videos].sort((a, b) => b.views - a.views);

    return {
      outperformingCount: longMetrics.outperformingCount + shortMetrics.outperformingCount,
      needsWorkCount: longMetrics.needsOptimizationCount + shortMetrics.needsOptimizationCount,
      avgEngagementPct: avgEng,
      truncatedTitles: longMetrics.truncatedTitlesCount + shortMetrics.truncatedTitlesCount,
      topPerformer: sortedByViews[0] ?? null,
      lowestPerformer: sortedByViews[sortedByViews.length - 1] ?? null,
    };
  }, [activeFormatMetrics, videos, longMetrics, shortMetrics]);

  const filterAndSortVideos = useCallback(
    (source: ChannelVideoDto[], formatAvgViews: number) => {
      const q = searchQuery.trim().toLowerCase();
      const list = source.filter((v) => {
        if (filterMode === "outperforming" && (formatAvgViews <= 0 || v.views < formatAvgViews)) {
          return false;
        }
        if (filterMode === "needs_improvement" && !videoNeedsOptimization(v, formatAvgViews)) {
          return false;
        }
        if (q && !v.title.toLowerCase().includes(q)) return false;
        return true;
      });

      return [...list].sort((a, b) => {
        switch (sortBy) {
          case "most_viewed":
            return b.views - a.views;
          case "least_viewed":
            return a.views - b.views;
          case "most_engaged":
            return b.ratingCount - a.ratingCount;
          case "highest_rate": {
            const rateA = a.views > 0 ? a.ratingCount / a.views : 0;
            const rateB = b.views > 0 ? b.ratingCount / b.views : 0;
            return rateB - rateA;
          }
          case "newest":
          default:
            return (b.publishedAt || "").localeCompare(a.publishedAt || "");
        }
      });
    },
    [searchQuery, filterMode, sortBy]
  );

  const longVideos = useMemo(
    () => filterAndSortVideos(rawLongVideos, longMetrics.avgViews),
    [filterAndSortVideos, rawLongVideos, longMetrics.avgViews]
  );
  const shortVideos = useMemo(
    () => filterAndSortVideos(rawShortVideos, shortMetrics.avgViews),
    [filterAndSortVideos, rawShortVideos, shortMetrics.avgViews]
  );

  const graphScopedVideos = useMemo(
    () => filterVideosByDateRange(scopedVideos, graphRange),
    [scopedVideos, graphRange]
  );

  const maxRatings = useMemo(
    () => Math.max(1, ...graphScopedVideos.map((v) => v.ratingCount)),
    [graphScopedVideos]
  );

  const graphHighlightVideos = useMemo(() => {
    const sorted = [...graphScopedVideos].sort((a, b) => b.views - a.views);
    return {
      topPerformer: sorted[0] ?? null,
      lowestPerformer: sorted[sorted.length - 1] ?? null,
    };
  }, [graphScopedVideos]);

  const igSnapshot = useMemo(
    () =>
      instagramOverview?.connected
        ? buildInstagramChannelSnapshot(instagramOverview)
        : null,
    [instagramOverview]
  );
  const igUsesPlays = useMemo(
    () => instagramUsesPlayMetrics(instagramOverview),
    [instagramOverview]
  );
  const igDiagnostics = useMemo(
    () => buildInstagramImprovementDiagnostics(instagramOverview),
    [instagramOverview]
  );
  const igHandle = cleanInstagramHandle(
    instagramOverview?.username ?? instagramStatus?.connectedUsername
  );

  const handleGenerateReachPlan = async () => {
    if (!channel) return;
    setLocalError(null);
    setRunningReachPlan(true);
    try {
      await api.streamGenerate(
        {
          projectId: channel.id,
          mode: "CHANNEL_AUDIT",
          youtubeUrl: channel.youtubeUrl || undefined,
          tone: channel.defaultTone,
          model: aiStatus?.primaryModel,
        },
        {
          onStage: () => {},
          onDone: (run) => {
            setGeneratedAuditRun(run);
            dispatch(upsertRun(run));
            void dispatch(refreshProjectRuns(channel.id));
          },
          onError: (msg) => setLocalError(msg),
        }
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to generate content reach plan");
    } finally {
      setRunningReachPlan(false);
    }
  };

  const contentReachImprovements = useMemo(() => {
    if (videos.length === 0) return [];
    const items: Array<{
      formatTag: "LONG-FORM" | "SHORTS" | "CROSS-FORMAT";
      title: string;
      status: "high" | "medium" | "good";
      metric: string;
      howToImproveReach: string;
      targetVideoId?: string;
      ctaLabel?: string;
    }> = [];

    if (sectionView !== "short" && rawLongVideos.length > 0) {
      const hiddenLongGems = rawLongVideos.filter((v) => {
        const rate = v.views > 0 ? (v.ratingCount / v.views) * 100 : 0;
        return rate >= longMetrics.avgEngagementPct && v.views < longMetrics.avgViews;
      });
      if (hiddenLongGems.length > 0) {
        const bestGem = [...hiddenLongGems].sort((a, b) => b.ratingCount - a.ratingCount)[0];
        items.push({
          formatTag: "LONG-FORM",
          title: "Long Videos Held Back by 16:9 Packaging",
          status: "high",
          metric: `${hiddenLongGems.length} long video(s) beat Long avg engagement (${longMetrics.avgEngagementPct}%) but sit below ${Math.round(longMetrics.avgViews).toLocaleString()} Long avg views`,
          howToImproveReach:
            "Viewers enjoy these episodes once clicked — upgrade the 16:9 thumbnail contrast and tighten the title to win more Browse & Suggested impressions.",
          targetVideoId: bestGem.videoId,
          ctaLabel: "Upgrade Packaging & Thumbnail",
        });
      }

      const longTruncated = rawLongVideos.filter((v) => v.titleLength > 60);
      if (longTruncated.length > 0) {
        items.push({
          formatTag: "LONG-FORM",
          title: "Long-Form Mobile Titles Exceed 60 Chars",
          status: longTruncated.length >= 3 ? "high" : "medium",
          metric: `${longTruncated.length} of ${rawLongVideos.length} long videos exceed 60 chars`,
          howToImproveReach:
            "Keep the curiosity payoff inside the first 45–60 characters so Home & Suggested mobile feeds don't truncate your hook.",
          targetVideoId: longTruncated[0].videoId,
          ctaLabel: "Shorten Long Video Title",
        });
      } else {
        items.push({
          formatTag: "LONG-FORM",
          title: "Long-Form Title Length Discipline",
          status: "good",
          metric: `100% of ${rawLongVideos.length} long videos <= 60 chars`,
          howToImproveReach:
            "Long titles fit cleanly on mobile; pair each with non-redundant 2–3 word 16:9 thumbnail text.",
        });
      }

      const weakLongDesc = rawLongVideos.filter((v) => !hasLongSeoDescription(v));
      if (weakLongDesc.length > 0) {
        items.push({
          formatTag: "LONG-FORM",
          title: "Long-Form Search SEO Descriptions & Chapters Gap",
          status: "medium",
          metric: `${weakLongDesc.length} of ${rawLongVideos.length} long video(s) have short/missing descriptions (<60ch)`,
          howToImproveReach:
            "Add keyword-rich first 2 sentences and 00:00-validated YouTube Chapters so Google & YouTube Search index your long-form episodes.",
          targetVideoId: weakLongDesc[0].videoId,
          ctaLabel: "Generate SEO Description & Chapters",
        });
      }
    }

    if (sectionView !== "long" && rawShortVideos.length > 0) {
      const hiddenShortGems = rawShortVideos.filter((v) => {
        const rate = v.views > 0 ? (v.ratingCount / v.views) * 100 : 0;
        return rate >= shortMetrics.avgEngagementPct && v.views < shortMetrics.avgViews;
      });
      if (hiddenShortGems.length > 0) {
        const bestShortGem = [...hiddenShortGems].sort((a, b) => b.ratingCount - a.ratingCount)[0];
        items.push({
          formatTag: "SHORTS",
          title: "High-Like Shorts Stalling Before Feed Takeoff",
          status: "high",
          metric: `${hiddenShortGems.length} Short(s) beat Shorts like rate (${shortMetrics.avgEngagementPct}%) but sit below ${Math.round(shortMetrics.avgViews).toLocaleString()} Short avg views`,
          howToImproveReach:
            "Viewers like these clips once stopped — tighten the first-2-second visual hook and loop ending to cut swipe-aways in the Shorts feed.",
          targetVideoId: bestShortGem.videoId,
          ctaLabel: "Optimize Short Hook",
        });
      }

      const clippedShortTitles = rawShortVideos.filter((v) => v.titleLength > 50);
      if (clippedShortTitles.length > 0) {
        items.push({
          formatTag: "SHORTS",
          title: "Shorts Hook Titles Clipped on Vertical Overlay (>50ch)",
          status: clippedShortTitles.length >= 2 ? "high" : "medium",
          metric: `${clippedShortTitles.length} of ${rawShortVideos.length} Shorts exceed 50 chars`,
          howToImproveReach:
            "The Shorts vertical player overlays the bottom title bar early — trim hooks under 50 chars with high-contrast punch words first.",
          targetVideoId: clippedShortTitles[0].videoId,
          ctaLabel: "Trim Short Hook Title",
        });
      } else {
        items.push({
          formatTag: "SHORTS",
          title: "Shorts Vertical Hook Length Discipline",
          status: "good",
          metric: `100% of ${rawShortVideos.length} Shorts <= 50 chars`,
          howToImproveReach:
            "Shorts titles stay readable over the vertical player without clipping.",
        });
      }

      const missingShortTags = rawShortVideos.filter((v) => !hasShortHashtag(v));
      if (missingShortTags.length > 0) {
        items.push({
          formatTag: "SHORTS",
          title: "Shorts Discovery Hashtag (#shorts) Coverage",
          status: "medium",
          metric: `${missingShortTags.length} of ${rawShortVideos.length} Short(s) missing #shorts tag`,
          howToImproveReach:
            "Include #shorts plus 1–2 niche topic hashtags to reinforce feed classification alongside your pinned Related Video link.",
          targetVideoId: missingShortTags[0].videoId,
          ctaLabel: "Update Short Copy",
        });
      }
    }

    if (rawShortVideos.length === 0 && rawLongVideos.length > 0) {
      items.push({
        formatTag: "CROSS-FORMAT",
        title: "Missing Shorts Reach Amplifier",
        status: "high",
        metric: "0 Shorts in latest uploads",
        howToImproveReach:
          "Extract 2–3 15–35s vertical clips from your top long-form video and link them via Related Video to funnel new reach onto your channel.",
        targetVideoId: longMetrics.topPerformer?.videoId,
        ctaLabel: "Extract Shorts from Top Long Video",
      });
    } else if (rawShortVideos.length > 0 && rawLongVideos.length > 0) {
      items.push({
        formatTag: "CROSS-FORMAT",
        title: "Cross-Format Reach Bridge (Shorts ↔ Long-Form)",
        status: "medium",
        metric: `Shorts avg ${Math.round(shortMetrics.avgViews).toLocaleString()} views (${shortMetrics.avgEngagementPct}% eng) vs Long avg ${Math.round(longMetrics.avgViews).toLocaleString()} views (${longMetrics.avgEngagementPct}% eng)`,
        howToImproveReach:
          shortMetrics.avgViews > longMetrics.avgViews
            ? "Your Shorts pull stronger top-of-funnel reach — attach Related Video links and pinned-comment CTAs pointing viewers to full episodes."
            : "Your Long-Form videos pull deeper views — clip peak moments into 20–35s Shorts teasers to bring new non-subscribers into your catalog.",
      });
    }

    return items;
  }, [videos.length, sectionView, rawLongVideos, rawShortVideos, longMetrics, shortMetrics]);

  if (loading) {
    return <StudioLoadingState />;
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Content & Video Analytics"
      pageSubtitle={
        channel
          ? `${snapshot?.channelTitle || channel.title}${igHandle ? ` • IG @${igHandle}` : ""} • Per-Video Reach & Optimization`
          : igHandle
          ? `IG @${igHandle} • Content Analytics`
          : "Per-Video Analytics"
      }
      headerActions={
        <Link
          href={platform === "instagram" ? "/channel-analytics#instagram" : "/channel-analytics"}
          className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-emerald"
        >
          <BarChart3 className="h-3.5 w-3.5 text-studio-emerald" />
          Channel Analytics
        </Link>
      }
    >
      <main className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
        {shortQueueMessage && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-studio-emerald/40 bg-studio-emerald/10 px-4 py-3 text-xs text-studio-emerald">
            <span className="font-medium">{shortQueueMessage}</span>
            <Link href="/shorts-queue" className="font-semibold underline">
              Open Shorts Queue &rarr;
            </Link>
          </div>
        )}

        <PlatformTabs
          platform={platform}
          onChange={setPlatform}
          youtubeBadge={channel ? `${videos.length} videos` : null}
          instagramBadge={
            instagramOverview?.connected || instagramStatus?.connected
              ? igHandle
                ? `@${igHandle}`
                : "Connected"
              : null
          }
          youtubePanel={
            !channel ? (
              <PlatformConnectPrompt
                platform="youtube"
                featureName="per-video metrics, engagement comparison, and Shorts ideas"
              />
            ) : (
              <>
                {error && (
                  <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
                    {error}
                  </div>
                )}

            <MetricSummaryGrid
              columns={5}
              items={[
                {
                  label:
                    sectionView === "short"
                      ? "Shorts Analyzed"
                      : sectionView === "long"
                      ? "Long Videos Analyzed"
                      : "Catalog Analyzed",
                  value: String(scopedVideos.length),
                  sub:
                    sectionView === "both"
                      ? `${rawLongVideos.length} Long • ${rawShortVideos.length} Shorts`
                      : sectionView === "short"
                      ? "Vertical (<60s)"
                      : "Long-Form horizontal",
                  icon: <Film className="h-3.5 w-3.5 text-studio-accent" />,
                },
                {
                  label:
                    sectionView === "short"
                      ? "Shorts Avg Views"
                      : sectionView === "long"
                      ? "Long Avg Views"
                      : "Beat Format Avg",
                  value: activeFormatMetrics
                    ? `${Math.round(activeFormatMetrics.avgViews).toLocaleString()} avg`
                    : String(stats.outperformingCount),
                  sub: activeFormatMetrics
                    ? `${activeFormatMetrics.outperformingCount}/${activeFormatMetrics.count} above avg`
                    : `L: ${Math.round(longMetrics.avgViews).toLocaleString()} • S: ${Math.round(shortMetrics.avgViews).toLocaleString()}`,
                  icon: <TrendingUp className="h-3.5 w-3.5 text-studio-emerald" />,
                },
                {
                  label: "Needs Optimization",
                  value: String(stats.needsWorkCount),
                  sub: "Titles or hooks to tighten",
                  icon: <AlertTriangle className="h-3.5 w-3.5 text-studio-amber" />,
                },
                {
                  label: "Engagement Rate",
                  value:
                    sectionView === "both"
                      ? `${longMetrics.avgEngagementPct}% / ${shortMetrics.avgEngagementPct}%`
                      : `${stats.avgEngagementPct}%`,
                  sub: sectionView === "both" ? "Long % vs Shorts %" : "Likes / Views in format",
                  icon: <ThumbsUp className="h-3.5 w-3.5 text-studio-pulse" />,
                },
                {
                  label: "Clipped Titles",
                  value: String(stats.truncatedTitles),
                  sub: `${longMetrics.truncatedTitlesCount}L (>60ch) • ${shortMetrics.truncatedTitlesCount}S (>50ch)`,
                  icon: <Flame className="h-3.5 w-3.5 text-studio-rose" />,
                },
              ]}
            />

            {videos.length > 0 && (
              <FormatBenchmarkComparisonCard
                platform="youtube"
                longMetrics={longMetrics}
                shortMetrics={shortMetrics}
              />
            )}

            {/* Per-Video Graphs (Scoped to Active Format) */}
            {scopedVideos.length > 0 && (
              <EngagementAndHighlightsGrid
                scopedVideos={graphScopedVideos}
                graphRange={graphRange}
                onChangeGraphRange={setGraphRange}
                maxRatings={maxRatings}
                topPerformer={graphHighlightVideos.topPerformer}
                lowestPerformer={graphHighlightVideos.lowestPerformer}
                title={
                  sectionView === "short"
                    ? "Shorts Engagement (Likes/Ratings)"
                    : sectionView === "long"
                    ? "Long-Form Engagement (Ratings)"
                    : "Engagement (Ratings) by Video"
                }
                subtitle="Compares viewer rating volume and like-to-view rate"
                highlightTitle={
                  sectionView === "short"
                    ? "Top Short vs. Highest-Upside Short"
                    : sectionView === "long"
                    ? "Top Long Video vs. Highest-Upside Long Video"
                    : "Top Performer vs. Highest-Upside Fix"
                }
                highlightSubtitle="Click either video to inspect format-specific suggestions"
              />
            )}

            {/* Areas of Improvement — How to Improve Content Reach */}
            {videos.length > 0 && (
              <section className="rounded-2xl border border-studio-amber/40 bg-studio-surface p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-studio-ink inline-flex items-center gap-2">
                      <Target className="h-4 w-4 text-studio-amber" />
                      Areas of Improvement &mdash; How to Improve Content Reach
                    </h2>
                    <p className="text-xs text-studio-muted">
                      Specific content packaging fixes, Shorts reach bridges, and CTR/search improvements across your videos.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={runningReachPlan}
                    onClick={handleGenerateReachPlan}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-3.5 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                  >
                    {runningReachPlan ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Generating Reach Plan...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{auditRun?.channelAudit ? "Regenerate AI Reach Plan" : "Generate AI Reach Plan"}</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {contentReachImprovements.map((item, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl border p-4 space-y-2 ${
                        item.status === "high"
                          ? "border-studio-rose/40 bg-studio-rose/5"
                          : item.status === "medium"
                          ? "border-studio-amber/40 bg-studio-amber/5"
                          : "border-studio-emerald/40 bg-studio-emerald/5"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-studio-ink inline-flex items-center gap-1.5">
                          {item.status === "good" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-studio-emerald shrink-0" />
                          ) : (
                            <AlertTriangle
                              className={`h-3.5 w-3.5 shrink-0 ${
                                item.status === "high" ? "text-studio-rose" : "text-studio-amber"
                              }`}
                            />
                          )}
                          <span>{item.title}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                              item.formatTag === "SHORTS"
                                ? "bg-studio-rose/15 text-studio-rose"
                                : item.formatTag === "LONG-FORM"
                                ? "bg-studio-accent/15 text-studio-accent"
                                : "bg-studio-pulse/15 text-studio-pulse"
                            }`}
                          >
                            {item.formatTag}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              item.status === "high"
                                ? "bg-studio-rose/15 text-studio-rose"
                                : item.status === "medium"
                                ? "bg-studio-amber/15 text-studio-amber"
                                : "bg-studio-emerald/15 text-studio-emerald"
                            }`}
                          >
                            {item.status === "good" ? "Strong" : `${item.status} impact`}
                          </span>
                        </div>
                      </div>
                      <p className="font-mono text-[11px] text-studio-muted">{item.metric}</p>
                      <p className="text-xs text-studio-ink/90 leading-relaxed">
                        <strong>How to improve reach:</strong> {item.howToImproveReach}
                      </p>
                      {item.targetVideoId && item.ctaLabel && (
                        <Link
                          href={`/videos/${item.targetVideoId}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-studio-accent hover:underline pt-1"
                        >
                          {item.ctaLabel}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  ))}
                </div>

                {auditRun?.channelAudit?.growthPlaybook?.increaseViewsIdeas && (
                  <div className="rounded-xl border border-studio-pulse/35 bg-studio-bg p-4 space-y-2">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-pulse">
                      <TrendingUp className="h-3.5 w-3.5" />
                      AI Playbook: How to Increase Video Reach &amp; Views
                    </p>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-studio-ink/90">
                      {auditRun.channelAudit.growthPlaybook.increaseViewsIdeas.map((idea, i) => (
                        <li key={i}>{idea}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            {/* Content Format Controls + Split Sections: Long Videos & Short Videos */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <SegmentedTabs
                label="YouTube format view"
                value={sectionView}
                onChange={setSectionView}
                fullWidthOnMobile
                items={[
                  { id: "both", label: `All (${videos.length})`, tone: "accent" },
                  { id: "long", label: `Long (${rawLongVideos.length})`, tone: "accent" },
                  { id: "short", label: `Shorts (${rawShortVideos.length})`, tone: "amber" },
                ]}
              />

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <div className="relative w-full sm:w-44">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-studio-muted" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter titles..."
                    className="w-full rounded-xl border border-studio-border bg-studio-bg pl-8 pr-3 py-1.5 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                  />
                </div>

                <select
                  value={filterMode}
                  onChange={(e) => setFilterMode(e.target.value as FilterMode)}
                  className="flex-1 sm:flex-none rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-ink focus:outline-none"
                >
                  <option value="all">All Performance</option>
                  <option value="needs_improvement">Needs Optimization</option>
                  <option value="outperforming">Outperforming Avg</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="flex-1 sm:flex-none rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-ink focus:outline-none"
                >
                  <option value="newest">Newest First</option>
                  <option value="most_viewed">Most Viewed</option>
                  <option value="least_viewed">Lowest Viewed</option>
                  <option value="most_engaged">Most Ratings</option>
                  <option value="highest_rate">Highest Engagement %</option>
                </select>
              </div>
            </div>

            {/* Section 1: Long Videos */}
            {(sectionView === "both" || sectionView === "long") && (
              <ContentFormatSection
                title="Long Videos"
                subtitle="Standard horizontal episodes (browse CTR, watch time, SEO descriptions & chapters)"
                badgeLabel="LONG-FORM"
                accentTone="accent"
                rawVideos={rawLongVideos}
                filteredVideos={longVideos}
                metrics={longMetrics}
                creatingShortId={creatingShortId}
                queuedVideoIds={queuedVideoIds}
                onCreateFutureShort={handleCreateFutureShort}
                emptyMessage="No long-form videos matched your current filter."
              />
            )}

            {/* Section 2: Short Videos */}
            {(sectionView === "both" || sectionView === "short") && (
              <ContentFormatSection
                title="Short Videos"
                subtitle="Vertical Shorts (<60s feed clips: hook retention, like-to-view rate, <=50ch titles & #shorts discovery)"
                badgeLabel="SHORTS"
                accentTone="rose"
                rawVideos={rawShortVideos}
                filteredVideos={shortVideos}
                metrics={shortMetrics}
                instagramStatus={instagramStatus}
                emptyMessage={
                  rawShortVideos.length === 0
                    ? "No Shorts detected in your recent catalog yet. Open any Long Video to extract high-retention Shorts hooks & timestamps."
                    : "No short videos matched your current filter."
                }
              />
            )}
              </>
            )
          }
          instagramPanel={
            loadingInstagram && !instagramOverview ? (
              <DataLoadingState label="Loading Instagram content metrics..." />
            ) : !instagramOverview?.connected || !igSnapshot ? (
              <PlatformConnectPrompt
                platform="instagram"
                featureName="Reel play rates, hook length checks, and engagement analytics"
              />
            ) : (
              <InstagramContentTab
                overview={instagramOverview}
                snapshot={igSnapshot}
                usesPlays={igUsesPlays}
                diagnostics={igDiagnostics}
                graphRange={graphRange}
                onChangeGraphRange={setGraphRange}
              />
            )
          }
        />
      </main>
    </StudioShell>
  );
}

function EngagementAndHighlightsGrid({
  scopedVideos,
  graphRange,
  onChangeGraphRange,
  maxRatings,
  topPerformer,
  lowestPerformer,
  title,
  subtitle,
  highlightTitle,
  highlightSubtitle,
  platform = "youtube",
  metricWord = "views",
}: Readonly<{
  scopedVideos: ChannelVideoDto[];
  graphRange: GraphDateRange;
  onChangeGraphRange: (next: GraphDateRange) => void;
  maxRatings: number;
  topPerformer: ChannelVideoDto | null;
  lowestPerformer: ChannelVideoDto | null;
  title: string;
  subtitle: string;
  highlightTitle: string;
  highlightSubtitle: string;
  platform?: "youtube" | "instagram";
  metricWord?: string;
}>) {
  const isInstagram = platform === "instagram";
  const shortTag = isInstagram ? "REEL" : "SHORT";
  const longTag = isInstagram ? "FEED" : "LONG";
  const shortName = isInstagram ? "Reel" : "Short";
  const longName = isInstagram ? "Feed Post" : "Long Video";

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-studio-ink">{title}</h2>
            <p className="text-[11px] text-studio-muted">
              {subtitle} ({getGraphDateRangeLabel(graphRange)})
            </p>
          </div>
          <GraphRangeButtons value={graphRange} onChange={onChangeGraphRange} />
        </div>
        {scopedVideos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-6 text-center text-xs text-studio-muted">
            No items published in {getGraphDateRangeLabel(graphRange)}. Switch to 28 Days or All.
          </div>
        ) : (
          <div className="space-y-2.5">
            {[...scopedVideos]
              .sort((a, b) => b.ratingCount - a.ratingCount)
              .slice(0, 6)
              .map((v) => {
                const pct = Math.max(5, Math.round((v.ratingCount / Math.max(1, maxRatings)) * 100));
                const rate = v.views > 0 ? ((v.ratingCount / v.views) * 100).toFixed(1) : "0.0";
                const rowContent = (
                  <>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-studio-ink group-hover:text-studio-accent inline-flex items-center gap-1.5 min-w-0">
                        <span
                          className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-bold ${
                            v.shortVideo
                              ? "bg-studio-rose/15 text-studio-rose"
                              : "bg-studio-accent/15 text-studio-accent"
                          }`}
                        >
                          {v.shortVideo ? shortTag : longTag}
                        </span>
                        <span className="truncate">{v.title}</span>
                      </span>
                      <span className="shrink-0 font-mono text-studio-pulse">
                        {v.ratingCount.toLocaleString()}
                        {isInstagram ? "" : ` (${rate}%)`}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full border border-studio-border bg-studio-bg">
                      <div
                        className={`h-full rounded-full transition-all ${
                          v.shortVideo ? "bg-studio-rose" : "bg-studio-pulse"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </>
                );
                return isInstagram ? (
                  <a
                    key={v.videoId}
                    href={v.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block space-y-1 group"
                  >
                    {rowContent}
                  </a>
                ) : (
                  <Link
                    key={v.videoId}
                    href={`/videos/${v.videoId}`}
                    className="block space-y-1 group"
                  >
                    {rowContent}
                  </Link>
                );
              })}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-studio-ink">{highlightTitle}</h2>
            <p className="text-[11px] text-studio-muted">
              {highlightSubtitle} ({getGraphDateRangeLabel(graphRange)})
            </p>
          </div>
          <GraphRangeButtons value={graphRange} onChange={onChangeGraphRange} />
        </div>

        {scopedVideos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-6 text-center text-xs text-studio-muted">
            No items published in {getGraphDateRangeLabel(graphRange)}. Switch to 28 Days or All.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {topPerformer && (
              isInstagram ? (
                <a
                  href={topPerformer.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl border border-studio-emerald/40 bg-studio-emerald/5 p-3.5 space-y-2 hover:border-studio-emerald transition"
                >
                  <span className="inline-flex rounded-full bg-studio-emerald/15 px-2 py-0.5 text-[10px] font-bold uppercase text-studio-emerald">
                    #1 Top {topPerformer.shortVideo ? shortName : longName}
                  </span>
                  <p className="text-xs font-bold text-studio-ink line-clamp-2">{topPerformer.title}</p>
                  <p className="font-mono text-xs text-studio-emerald">
                    {topPerformer.views.toLocaleString()} {metricWord} &bull;{" "}
                    {topPerformer.ratingCount.toLocaleString()} interactions
                  </p>
                </a>
              ) : (
                <Link
                  href={`/videos/${topPerformer.videoId}`}
                  className="rounded-xl border border-studio-emerald/40 bg-studio-emerald/5 p-3.5 space-y-2 hover:border-studio-emerald transition"
                >
                  <span className="inline-flex rounded-full bg-studio-emerald/15 px-2 py-0.5 text-[10px] font-bold uppercase text-studio-emerald">
                    #1 Top {topPerformer.shortVideo ? shortName : longName}
                  </span>
                  <p className="text-xs font-bold text-studio-ink line-clamp-2">{topPerformer.title}</p>
                  <p className="font-mono text-xs text-studio-emerald">
                    {topPerformer.views.toLocaleString()} {metricWord} &bull;{" "}
                    {topPerformer.ratingCount.toLocaleString()} likes
                  </p>
                </Link>
              )
            )}

            {lowestPerformer && (
              isInstagram ? (
                <a
                  href={lowestPerformer.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl border border-studio-amber/40 bg-studio-amber/5 p-3.5 space-y-2 hover:border-studio-amber transition"
                >
                  <span className="inline-flex rounded-full bg-studio-amber/15 px-2 py-0.5 text-[10px] font-bold uppercase text-studio-amber">
                    Upside {lowestPerformer.shortVideo ? shortName : longName}
                  </span>
                  <p className="text-xs font-bold text-studio-ink line-clamp-2">{lowestPerformer.title}</p>
                  <p className="font-mono text-xs text-studio-amber">
                    {lowestPerformer.views.toLocaleString()} {metricWord} &bull;{" "}
                    {lowestPerformer.titleLength}/50ch hook
                  </p>
                </a>
              ) : (
                <Link
                  href={`/videos/${lowestPerformer.videoId}`}
                  className="rounded-xl border border-studio-amber/40 bg-studio-amber/5 p-3.5 space-y-2 hover:border-studio-amber transition"
                >
                  <span className="inline-flex rounded-full bg-studio-amber/15 px-2 py-0.5 text-[10px] font-bold uppercase text-studio-amber">
                    Upside {lowestPerformer.shortVideo ? shortName : longName}
                  </span>
                  <p className="text-xs font-bold text-studio-ink line-clamp-2">{lowestPerformer.title}</p>
                  <p className="font-mono text-xs text-studio-amber">
                    {lowestPerformer.views.toLocaleString()} {metricWord} &bull;{" "}
                    {lowestPerformer.titleLength}/{getTitleLimitForVideo(lowestPerformer)}ch title
                  </p>
                </Link>
              )
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function InstagramContentTab({
  overview,
  snapshot,
  usesPlays,
  diagnostics,
  graphRange,
  onChangeGraphRange,
}: Readonly<{
  overview: InstagramOverviewResponse;
  snapshot: ReturnType<typeof buildInstagramChannelSnapshot>;
  usesPlays: boolean;
  diagnostics: ReturnType<typeof buildInstagramImprovementDiagnostics>;
  graphRange: GraphDateRange;
  onChangeGraphRange: (next: GraphDateRange) => void;
}>) {
  const [igSectionView, setIgSectionView] = useState<SectionView>("both");
  const [igSearch, setIgSearch] = useState("");
  const [igSortBy, setIgSortBy] = useState<SortKey>("newest");

  const rawIgFeeds = useMemo(
    () => snapshot.videos.filter((v) => !v.shortVideo),
    [snapshot.videos]
  );
  const rawIgReels = useMemo(
    () => snapshot.videos.filter((v) => v.shortVideo),
    [snapshot.videos]
  );
  const igFeedMetrics = useMemo(
    () => computeFormatMetrics(rawIgFeeds, "long"),
    [rawIgFeeds]
  );
  const igReelMetrics = useMemo(
    () => computeFormatMetrics(rawIgReels, "short"),
    [rawIgReels]
  );

  const scopedPosts = useMemo(() => {
    if (igSectionView === "long") return rawIgFeeds;
    if (igSectionView === "short") return rawIgReels;
    return snapshot.videos;
  }, [igSectionView, rawIgFeeds, rawIgReels, snapshot.videos]);

  const filterAndSortIg = useCallback(
    (source: ChannelVideoDto[]) => {
      const q = igSearch.trim().toLowerCase();
      const list = q ? source.filter((v) => v.title.toLowerCase().includes(q)) : source;
      return [...list].sort((a, b) => {
        switch (igSortBy) {
          case "most_viewed":
            return b.views - a.views;
          case "least_viewed":
            return a.views - b.views;
          case "most_engaged":
            return b.ratingCount - a.ratingCount;
          case "highest_rate": {
            const rateA = a.views > 0 ? a.ratingCount / a.views : 0;
            const rateB = b.views > 0 ? b.ratingCount / b.views : 0;
            return rateB - rateA;
          }
          case "newest":
          default:
            return (b.publishedAt || "").localeCompare(a.publishedAt || "");
        }
      });
    },
    [igSearch, igSortBy]
  );

  const filteredIgFeeds = useMemo(() => filterAndSortIg(rawIgFeeds), [filterAndSortIg, rawIgFeeds]);
  const filteredIgReels = useMemo(() => filterAndSortIg(rawIgReels), [filterAndSortIg, rawIgReels]);

  const graphScoped = useMemo(
    () => filterVideosByDateRange(scopedPosts, graphRange),
    [scopedPosts, graphRange]
  );
  const maxInteractions = useMemo(
    () => Math.max(1, ...graphScoped.map((v) => v.ratingCount)),
    [graphScoped]
  );
  const highlights = useMemo(() => {
    const sorted = [...graphScoped].sort((a, b) => b.views - a.views);
    return {
      topPerformer: sorted[0] ?? null,
      lowestPerformer: sorted[sorted.length - 1] ?? null,
    };
  }, [graphScoped]);
  const longHooksCount = useMemo(
    () => snapshot.videos.filter((v) => v.titleLength > 50).length,
    [snapshot.videos]
  );

  return (
    <>
      <MetricSummaryGrid
        columns={5}
        items={[
          {
            label: "Recent IG Media",
            value: String(snapshot.videoCount),
            sub: `${snapshot.shortsCount} Reels • ${snapshot.longFormCount} Feed`,
            icon: <Instagram className="h-3.5 w-3.5 text-fuchsia-400" />,
          },
          {
            label: usesPlays ? "Total Recent Views" : "Total Interactions",
            value: snapshot.totalViews.toLocaleString(),
            sub: `Avg ${Math.round(snapshot.averageViews).toLocaleString()} / post`,
            icon: <Eye className="h-3.5 w-3.5 text-studio-pulse" />,
          },
          {
            label: "Recent Likes",
            value: overview.totalRecentLikes.toLocaleString(),
            sub: "Across fetched media",
            icon: <ThumbsUp className="h-3.5 w-3.5 text-fuchsia-400" />,
          },
          {
            label: "Recent Comments",
            value: overview.totalRecentComments.toLocaleString(),
            sub: `${overview.totalReelsPublishedFromStudio} posted via Studio`,
            icon: <Sparkles className="h-3.5 w-3.5 text-studio-emerald" />,
          },
          {
            label: "Long First Lines (>50ch)",
            value: String(longHooksCount),
            sub: "Opening hooks >50ch clip on mobile",
            icon: <Flame className="h-3.5 w-3.5 text-studio-rose" />,
          },
        ]}
      />

      {overview.note && (
        <div className="rounded-xl border border-studio-amber/40 bg-studio-amber/10 px-4 py-2.5 text-xs text-studio-amber">
          {overview.note}
        </div>
      )}

      {snapshot.videos.length > 0 && (
        <FormatBenchmarkComparisonCard
          platform="instagram"
          longMetrics={igFeedMetrics}
          shortMetrics={igReelMetrics}
        />
      )}

      {scopedPosts.length > 0 && (
        <EngagementAndHighlightsGrid
          scopedVideos={graphScoped}
          graphRange={graphRange}
          onChangeGraphRange={onChangeGraphRange}
          maxRatings={maxInteractions}
          topPerformer={highlights.topPerformer}
          lowestPerformer={highlights.lowestPerformer}
          title="Instagram Interactions (Likes + Comments) by Post"
          subtitle="Compares per-Reel engagement volume across your recent feed"
          highlightTitle="Top Instagram Post vs. Highest-Upside Post"
          highlightSubtitle="Click either card to open it on Instagram"
          platform="instagram"
          metricWord={usesPlays ? "views" : "interactions"}
        />
      )}

      {diagnostics.length > 0 && (
        <section className="rounded-2xl border border-fuchsia-500/35 bg-studio-surface p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-studio-ink inline-flex items-center gap-2">
              <Target className="h-4 w-4 text-fuchsia-400" />
              Instagram Reach Improvements (
              {diagnostics.filter((d) => d.severity !== "good").length} flagged)
            </h2>
            <p className="text-xs text-studio-muted">
              Specific caption hook, Reels frequency, and Studio cross-posting opportunities across
              your Instagram media.
            </p>
          </div>
          <ChannelDiagnosticsGrid
            items={diagnostics}
            actionTextClassName="text-fuchsia-300"
            recommendationLabel="How to improve reach:"
          />
        </section>
      )}

      {snapshot.videos.length > 0 && (
        <>
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <SegmentedTabs
              label="Instagram format view"
              value={igSectionView}
              onChange={setIgSectionView}
              fullWidthOnMobile
              items={[
                { id: "both", label: `All (${snapshot.videos.length})`, tone: "fuchsia" },
                { id: "short", label: `Reels (${rawIgReels.length})`, tone: "fuchsia" },
                { id: "long", label: `Feed (${rawIgFeeds.length})`, tone: "accent" },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <div className="relative w-full sm:w-44">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-studio-muted" />
                <input
                  type="text"
                  value={igSearch}
                  onChange={(e) => setIgSearch(e.target.value)}
                  placeholder="Filter captions..."
                  className="w-full rounded-xl border border-studio-border bg-studio-bg pl-8 pr-3 py-1.5 text-xs text-studio-ink focus:border-fuchsia-400 focus:outline-none"
                />
              </div>
              <select
                aria-label="Sort Instagram posts"
                value={igSortBy}
                onChange={(e) => setIgSortBy(e.target.value as SortKey)}
                className="flex-1 sm:flex-none rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-ink focus:outline-none"
              >
                <option value="newest">Newest First</option>
                <option value="most_viewed">Most {usesPlays ? "Viewed" : "Interacted"}</option>
                <option value="least_viewed">Lowest {usesPlays ? "Viewed" : "Interacted"}</option>
                <option value="most_engaged">Most Likes + Comments</option>
              </select>
            </div>
          </div>

          {(igSectionView === "both" || igSectionView === "short") && (
            <ContentFormatSection
              platform="instagram"
              title="Instagram Reels"
              subtitle="Vertical Reels (<90s discovery clips: hook line <=50ch & high engagement rate)"
              badgeLabel="REELS"
              accentTone="rose"
              rawVideos={rawIgReels}
              filteredVideos={filteredIgReels}
              metrics={igReelMetrics}
              emptyMessage="No Instagram Reels matched your current filter."
            />
          )}

          {(igSectionView === "both" || igSectionView === "long") && rawIgFeeds.length > 0 && (
            <ContentFormatSection
              platform="instagram"
              title="Instagram Feed & Carousel Posts"
              subtitle="Feed posts & carousels measured on likes, comments, and caption hook clarity"
              badgeLabel="FEED"
              accentTone="accent"
              rawVideos={rawIgFeeds}
              filteredVideos={filteredIgFeeds}
              metrics={igFeedMetrics}
              emptyMessage="No Instagram Feed posts matched your current filter."
            />
          )}
        </>
      )}
    </>
  );
}

function FormatBenchmarkComparisonCard({
  platform,
  longMetrics,
  shortMetrics,
}: Readonly<{
  platform: CreatorPlatform;
  longMetrics: FormatMetrics;
  shortMetrics: FormatMetrics;
}>) {
  const isIg = platform === "instagram";
  const meta = getPlatformUiMeta(platform);

  return (
    <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-studio-ink">
          {meta.shortFormatLabel} vs. {meta.longFormatLabel} Comparison
        </h2>
        <p className="text-[11px] text-studio-muted">
          Each post is compared strictly against its own format average so {meta.shortFormatLabel} and{" "}
          {meta.longFormatLabel} stay fair and easy to interpret.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-studio-accent/35 bg-studio-bg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-studio-accent">
              {meta.longFormatLabel.toUpperCase()} ({longMetrics.count})
            </span>
            <span className="font-mono text-[11px] text-studio-muted">
              Hook limit &le;{meta.hookLimitLong}ch
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono">
            <MiniMetric
              label={`Avg ${meta.metricTitle}`}
              value={Math.round(longMetrics.avgViews).toLocaleString()}
            />
            <MiniMetric label="Median" value={longMetrics.medianViews.toLocaleString()} />
            <MiniMetric label="Engagement" value={`${longMetrics.avgEngagementPct}%`} />
            <MiniMetric
              label={`Hooks <=${meta.hookLimitLong}ch`}
              value={`${longMetrics.crispTitlesCount}/${longMetrics.count}`}
            />
            {!isIg && (
              <MiniMetric
                label="SEO Desc >=60ch"
                value={`${longMetrics.formatPackagingReadyCount}/${longMetrics.count}`}
              />
            )}
            <MiniMetric
              label="Cadence"
              value={longMetrics.avgUploadGapDays > 0 ? `${longMetrics.avgUploadGapDays}d` : "—"}
            />
            {longMetrics.totalWatchTimeHours > 0 && (
              <MiniMetric label="Watch Time" value={`${longMetrics.totalWatchTimeHours}h`} />
            )}
            {longMetrics.avgDurationSeconds > 0 && (
              <MiniMetric
                label="Avg Len"
                value={formatVideoDuration(longMetrics.avgDurationSeconds)}
              />
            )}
          </div>
        </div>

        <div
          className={`rounded-xl border bg-studio-bg p-4 space-y-3 ${
            isIg ? "border-fuchsia-500/35" : "border-studio-rose/35"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                isIg ? "text-fuchsia-300" : "text-studio-rose"
              }`}
            >
              {meta.shortFormatLabel.toUpperCase()} ({shortMetrics.count})
            </span>
            <span className="font-mono text-[11px] text-studio-muted">
              Hook limit &le;{meta.hookLimitShort}ch &bull; Vertical 9:16
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono">
            <MiniMetric
              label={`Avg ${meta.metricTitle}`}
              value={Math.round(shortMetrics.avgViews).toLocaleString()}
            />
            <MiniMetric label="Median" value={shortMetrics.medianViews.toLocaleString()} />
            <MiniMetric label="Engagement" value={`${shortMetrics.avgEngagementPct}%`} />
            <MiniMetric
              label={`Hooks <=${meta.hookLimitShort}ch`}
              value={`${shortMetrics.crispTitlesCount}/${shortMetrics.count}`}
            />
            {!isIg && (
              <MiniMetric
                label="#shorts Tagged"
                value={`${shortMetrics.formatPackagingReadyCount}/${shortMetrics.count}`}
              />
            )}
            <MiniMetric
              label="Cadence"
              value={shortMetrics.avgUploadGapDays > 0 ? `${shortMetrics.avgUploadGapDays}d` : "—"}
            />
            {shortMetrics.avgDurationSeconds > 0 && (
              <MiniMetric
                label="Avg Clip Len"
                value={formatVideoDuration(shortMetrics.avgDurationSeconds)}
              />
            )}
            {shortMetrics.avgCompletionPct > 0 && (
              <MiniMetric label="Retention" value={`${shortMetrics.avgCompletionPct}%`} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function ContentFormatSection({
  platform = "youtube",
  title,
  subtitle,
  badgeLabel,
  accentTone,
  rawVideos,
  filteredVideos,
  metrics,
  creatingShortId,
  queuedVideoIds,
  onCreateFutureShort,
  instagramStatus,
  emptyMessage,
}: {
  platform?: CreatorPlatform;
  title: string;
  subtitle: string;
  badgeLabel: string;
  accentTone: "accent" | "rose";
  rawVideos: ChannelVideoDto[];
  filteredVideos: ChannelVideoDto[];
  metrics: FormatMetrics;
  creatingShortId?: string | null;
  queuedVideoIds?: Record<string, boolean>;
  onCreateFutureShort?: (video: ChannelVideoDto) => Promise<void>;
  instagramStatus?: InstagramConnectionStatusResponse | null;
  emptyMessage: string;
}) {
  const isInstagram = platform === "instagram";
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  useEffect(() => {
    setPage(1);
  }, [filteredVideos.length]);

  const paged = paginateItems(filteredVideos, page, pageSize);
  const isShortSection = metrics.format === "short";
  const sectionAvgViews = Math.round(metrics.avgViews);

  return (
    <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-studio-ink">{title}</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                accentTone === "rose"
                  ? "bg-studio-rose/15 text-studio-rose border border-studio-rose/35"
                  : "bg-studio-accent/15 text-studio-accent border border-studio-accent/35"
              }`}
            >
              {badgeLabel} &bull; {rawVideos.length}
            </span>
            {isShortSection && instagramStatus?.connected && (
              <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/40 bg-fuchsia-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-fuchsia-300">
                <Instagram className="h-3 w-3" />
                IG{" "}
                {instagramStatus.connectedUsername &&
                instagramStatus.connectedUsername !== "instagram_creator"
                  ? `@${instagramStatus.connectedUsername.replace(/^@/, "")}`
                  : "Connected"}
              </span>
            )}
          </div>
          <p className="text-xs text-studio-muted mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-ink">
            Total: <strong>{metrics.totalViews.toLocaleString()}</strong>
          </span>
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-pulse">
            {isShortSection ? "Short Avg:" : "Long Avg:"}{" "}
            <strong>{sectionAvgViews.toLocaleString()}</strong>
          </span>
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-muted">
            Median: <strong>{metrics.medianViews.toLocaleString()}</strong>
          </span>
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-emerald">
            {isShortSection ? "Like Rate:" : "Eng Rate:"}{" "}
            <strong>{metrics.avgEngagementPct.toFixed(2)}%</strong>
          </span>
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-muted">
            {isShortSection ? "Hook <=50ch:" : "Mobile <=60ch:"}{" "}
            <strong>{metrics.crispTitlesCount}/{rawVideos.length}</strong>
          </span>
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-muted">
            {isShortSection ? "#shorts:" : "SEO Desc:"}{" "}
            <strong>{metrics.formatPackagingReadyCount}/{rawVideos.length}</strong>
          </span>
          {metrics.avgDurationSeconds > 0 && (
            <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-accent">
              Avg Len: <strong>{formatVideoDuration(metrics.avgDurationSeconds)}</strong>
            </span>
          )}
          {isShortSection && metrics.avgCompletionPct > 0 && (
            <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-emerald">
              Retention: <strong>{metrics.avgCompletionPct}%</strong>
            </span>
          )}
          {!isShortSection && metrics.totalWatchTimeHours > 0 && (
            <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-emerald">
              Watch Time: <strong>{metrics.totalWatchTimeHours}h</strong>
            </span>
          )}
          {metrics.avgUploadGapDays > 0 && (
            <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-amber">
              Cadence: <strong>{metrics.avgUploadGapDays}d</strong>
            </span>
          )}
        </div>
      </div>

      {filteredVideos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg p-6 text-center text-xs text-studio-muted">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-2.5">
          {paged.items.map((video) => {
            const deltaPct = formatAvgDeltaPct(video.views, metrics.avgViews);
            const aboveAvg = video.views >= metrics.avgViews;
            const engRate = video.views > 0 ? ((video.ratingCount / video.views) * 100).toFixed(2) : "0.00";
            const titleLimit = getTitleLimitForVideo(video);
            const crispTitle = video.titleLength <= titleLimit;
            const durText = formatVideoDuration(video.durationSeconds);

            return (
              <div
                key={video.videoId}
                className="rounded-xl border border-studio-border bg-studio-bg p-3.5 hover:border-studio-accent/50 transition space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-col sm:flex-row sm:items-start gap-3 min-w-0 flex-1">
                  {video.thumbnailUrl && (
                    isInstagram ? (
                      <a
                        href={safeHttpUrl(video.url) ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 w-full sm:w-auto"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={video.thumbnailUrl}
                          alt={video.title}
                          className="w-full sm:w-28 aspect-video sm:aspect-auto sm:h-16 rounded-lg border border-studio-border object-cover"
                        />
                      </a>
                    ) : (
                      <Link href={`/videos/${video.videoId}`} className="shrink-0 w-full sm:w-auto">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={video.thumbnailUrl}
                          alt={video.title}
                          className="w-full sm:w-28 aspect-video sm:aspect-auto sm:h-16 rounded-lg border border-studio-border object-cover"
                        />
                      </Link>
                    )
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          video.shortVideo
                            ? isInstagram
                              ? "bg-fuchsia-500/15 text-fuchsia-300"
                              : "bg-studio-rose/15 text-studio-rose"
                            : "bg-studio-accent/15 text-studio-accent"
                        }`}
                      >
                        {video.shortVideo
                          ? isInstagram
                            ? "REEL"
                            : "SHORT"
                          : isInstagram
                          ? "FEED POST"
                          : "LONG VIDEO"}
                      </span>
                      <span className="font-mono text-[11px] text-studio-muted">
                        {video.publishedAt ? video.publishedAt.slice(0, 10) : "—"}
                      </span>
                      {durText !== "—" && (
                        <span className="rounded border border-studio-border bg-studio-surface px-1.5 py-0.5 font-mono text-[10px] text-studio-ink">
                          {durText}
                        </span>
                      )}
                      <span
                        className={`font-mono text-[10px] ${
                          crispTitle ? "text-studio-emerald" : "text-studio-amber"
                        }`}
                      >
                        {video.titleLength}/{titleLimit}ch{" "}
                        {video.shortVideo || isInstagram
                          ? crispTitle
                            ? "(hook crisp)"
                            : "(hook clipped)"
                          : crispTitle
                          ? "(crisp)"
                          : "(mobile truncated)"}
                      </span>
                      {!isInstagram && (
                        video.shortVideo ? (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-mono ${
                              hasShortHashtag(video)
                                ? "bg-studio-emerald/15 text-studio-emerald"
                                : "bg-studio-amber/15 text-studio-amber"
                            }`}
                          >
                            {hasShortHashtag(video) ? "#shorts ✓" : "no #shorts"}
                          </span>
                        ) : (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-mono ${
                              hasLongSeoDescription(video)
                                ? "bg-studio-emerald/15 text-studio-emerald"
                                : "bg-studio-amber/15 text-studio-amber"
                            }`}
                          >
                            {hasLongSeoDescription(video) ? "SEO Desc ✓" : "Thin Desc"}
                          </span>
                        )
                      )}
                    </div>

                    {isInstagram ? (
                      <a
                        href={safeHttpUrl(video.url) ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-sm font-semibold text-studio-ink line-clamp-1 hover:text-fuchsia-300"
                      >
                        {video.title}
                      </a>
                    ) : (
                      <Link
                        href={`/videos/${video.videoId}`}
                        className="block text-sm font-semibold text-studio-ink line-clamp-1 hover:text-studio-accent"
                      >
                        {video.title}
                      </Link>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs text-studio-muted font-mono">
                      <span className="inline-flex items-center gap-1 text-studio-ink">
                        <Eye className="h-3.5 w-3.5 text-studio-pulse" />
                        {video.views.toLocaleString()} views
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] ${
                          aboveAvg
                            ? "bg-studio-emerald/15 text-studio-emerald"
                            : "bg-studio-amber/15 text-studio-amber"
                        }`}
                      >
                        {aboveAvg ? `+${deltaPct}%` : `${deltaPct}%`} vs {isShortSection ? "Short" : "Long"} avg
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ThumbsUp className="h-3 w-3 text-studio-accent" />
                        {video.ratingCount.toLocaleString()} ({engRate}%)
                      </span>
                      {(video.avgViewDurationSeconds ?? 0) > 0 && (
                        <span className="text-studio-pulse">
                          Avg watch: {formatVideoDuration(video.avgViewDurationSeconds)}
                        </span>
                      )}
                      {!video.shortVideo && (video.watchTimeMinutes ?? 0) > 0 && (
                        <span className="text-studio-emerald">
                          {Math.round(video.watchTimeMinutes ?? 0).toLocaleString()}m watch
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 w-full md:w-auto shrink-0">
                  {safeHttpUrl(video.url) && (
                    <a
                      href={safeHttpUrl(video.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5 text-xs text-studio-muted hover:text-studio-ink"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {isInstagram ? "Open Post" : "Watch"}
                    </a>
                  )}
                  {isInstagram ? (
                    <Link
                      href="/dashboard?mode=TEXT"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-500"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      Rewrite Hook in Studio
                    </Link>
                  ) : (
                    <>
                      <Link
                        href={`/thumbnail-studio?videoId=${video.videoId}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-studio-pulse/40 bg-studio-pulse/10 px-2.5 py-1.5 text-xs font-medium text-studio-pulse hover:bg-studio-pulse/20"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        Thumbnails
                      </Link>
                      {!video.shortVideo && onCreateFutureShort && (
                        <button
                          type="button"
                          disabled={creatingShortId === video.videoId}
                          onClick={() => void onCreateFutureShort(video)}
                          className="inline-flex items-center gap-1 rounded-lg border border-studio-rose/40 bg-studio-rose/10 px-2.5 py-1.5 text-xs font-medium text-studio-rose hover:bg-studio-rose/20 disabled:opacity-50"
                        >
                          {creatingShortId === video.videoId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Scissors className="h-3.5 w-3.5" />
                          )}
                          {queuedVideoIds?.[video.videoId] ? "Short Queued" : "Create Future Short"}
                        </button>
                      )}
                      <Link
                        href={`/videos/${video.videoId}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-studio-accent px-3 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90"
                      >
                        <Wand2 className="h-3.5 w-3.5" />
                        Video Details &amp; Optimize
                      </Link>
                    </>
                  )}
                </div>
                </div>
              </div>
            );
          })}

          <PaginationBar
            page={paged.page}
            totalPages={paged.totalPages}
            totalItems={paged.totalItems}
            startIndex={paged.startIndex}
            endIndex={paged.endIndex}
            pageSize={paged.pageSize}
            pageSizeOptions={[6, 10, 20]}
            onPageChange={setPage}
            onPageSizeChange={(next) => {
              setPageSize(next);
              setPage(1);
            }}
          />
        </div>
      )}
    </section>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5">
      <p className="text-[10px] text-studio-muted truncate">{label}</p>
      <p className="text-xs font-bold text-studio-ink">{value}</p>
    </div>
  );
}
