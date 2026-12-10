"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  Crown,
  ExternalLink,
  Eye,
  Film,
  Flame,
  GitCompare,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Timer,
  TrendingDown,
  TrendingUp,
  Tv,
  Wand2,
} from "lucide-react";
import { PaginationBar } from "@/components/PaginationBar";
import { StudioShell } from "@/components/StudioShell";
import { api, getStoredToken } from "@/lib/api";
import { paginateItems } from "@/lib/pagination";
import {
  buildUploadGaps,
  compareTwoVideos,
  computeGapHours,
  formatGapDuration,
  HeadToHeadComparison,
  selectTopComparisonPair,
  sortVideosByViews,
  sortVideosChronological,
  TopComparisonPreset,
} from "@/lib/uploadComparison";
import type {
  AiStatusResponse,
  ChannelSnapshotDto,
  ChannelVideoDto,
  ProjectResponse,
  UserSummary,
} from "@/types/api";

export default function UploadComparisonPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [channel, setChannel] = useState<ProjectResponse | null>(null);
  const [snapshot, setSnapshot] = useState<ChannelSnapshotDto | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [gapPage, setGapPage] = useState(1);
  const [topPreset, setTopPreset] = useState<TopComparisonPreset>("top_pair");
  const [customLeftId, setCustomLeftId] = useState<string>("");
  const [customRightId, setCustomRightId] = useState<string>("");

  const refreshLiveCatalog = useCallback(async (projectId: string, url?: string) => {
    setRefreshing(true);
    setError(null);
    try {
      const fresh = await api.getChannelAnalytics(projectId, url);
      setSnapshot(fresh);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load channel videos");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!getStoredToken()) {
      router.replace("/login");
      return;
    }

    const load = async () => {
      const [me, myChannel, ai] = await Promise.all([
        api.me(),
        api.getMyChannel(),
        api.getAiStatus(),
      ]);
      setUser(me);
      setChannel(myChannel);
      setAiStatus(ai);

      if (myChannel) {
        const runs = await api.listProjectRuns(myChannel.id);
        const snapRun = runs.find((r) => r.channelSnapshot != null);
        if (snapRun?.channelSnapshot) {
          setSnapshot(snapRun.channelSnapshot);
          if (myChannel.youtubeUrl) {
            void refreshLiveCatalog(myChannel.id, myChannel.youtubeUrl);
          }
        } else if (myChannel.youtubeUrl) {
          await refreshLiveCatalog(myChannel.id, myChannel.youtubeUrl);
        }
      }
    };

    load()
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load upload comparison"))
      .finally(() => setLoading(false));
  }, [router, refreshLiveCatalog]);

  const videos = useMemo(() => snapshot?.videos ?? [], [snapshot]);
  const chronological = useMemo(() => sortVideosChronological(videos), [videos]);
  const rankedByViews = useMemo(() => sortVideosByViews(videos), [videos]);

  useEffect(() => {
    if (rankedByViews.length > 0 && !customLeftId) {
      setCustomLeftId(rankedByViews[0].videoId);
    }
    if (rankedByViews.length > 1 && !customRightId) {
      setCustomRightId(rankedByViews[1].videoId);
    }
  }, [rankedByViews, customLeftId, customRightId]);

  const uploadGaps = useMemo(
    () => buildUploadGaps(videos, snapshot?.averageDaysBetweenUploads ?? 0),
    [videos, snapshot?.averageDaysBetweenUploads]
  );
  const pagedGaps = paginateItems(uploadGaps, gapPage, 6);
  const maxGapHours = useMemo(
    () => Math.max(1, ...uploadGaps.map((g) => g.gapHours)),
    [uploadGaps]
  );

  // Format-specific last two upload cycle gaps
  const longFormGap = useMemo(() => {
    const longs = chronological.filter((v) => !v.shortVideo);
    if (longs.length < 2) return null;
    return formatGapDuration(computeGapHours(longs[0].publishedAt, longs[1].publishedAt));
  }, [chronological]);

  const shortsGap = useMemo(() => {
    const shorts = chronological.filter((v) => v.shortVideo);
    if (shorts.length < 2) return null;
    return formatGapDuration(computeGapHours(shorts[0].publishedAt, shorts[1].publishedAt));
  }, [chronological]);

  // Last Two Uploads Comparison (#1 Latest vs #2 Previous)
  const lastTwoComparison = useMemo(() => {
    if (chronological.length < 2) return null;
    return compareTwoVideos(chronological[0], chronological[1]);
  }, [chronological]);

  // Top Content Comparison Pair
  const topSelection = useMemo(() => {
    if (topPreset === "custom") {
      const left = videos.find((v) => v.videoId === customLeftId) ?? rankedByViews[0] ?? null;
      const right = videos.find((v) => v.videoId === customRightId) ?? rankedByViews[1] ?? null;
      return {
        left,
        right,
        leftLabel: "Selected Video A",
        rightLabel: "Selected Video B",
      };
    }
    return selectTopComparisonPair(videos, topPreset);
  }, [videos, rankedByViews, topPreset, customLeftId, customRightId]);

  const topComparison = useMemo(() => {
    if (!topSelection.left || !topSelection.right) return null;
    return compareTwoVideos(topSelection.left, topSelection.right);
  }, [topSelection]);

  const latestGap = uploadGaps[0] ?? null;
  const lastTwoViewsMetric = lastTwoComparison?.metrics.find((m) => m.label === "Total Views") ?? null;

  if (loading) {
    return (
      <div className="min-h-screen bg-studio-bg flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-studio-accent" />
      </div>
    );
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Upload Cycle & Top Content Comparison"
      pageSubtitle={channel ? `${snapshot?.channelTitle || channel.title}` : "Connect a channel"}
      headerActions={
        <>
          <Link
            href="/video-analytics"
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent"
          >
            <Film className="h-3.5 w-3.5 text-studio-accent" />
            Content Analytics
          </Link>
          {channel && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => refreshLiveCatalog(channel.id, channel.youtubeUrl || undefined)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-elevated px-3 py-1.5 text-xs font-semibold text-studio-ink hover:border-studio-accent disabled:opacity-50"
            >
              {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh Data
            </button>
          )}
        </>
      }
    >
      <main className="mx-auto w-full max-w-[1600px] px-4 sm:px-6 py-6 space-y-6">
        {error && (
          <div className="rounded-2xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
            {error}
          </div>
        )}

        {!channel ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface p-10 text-center space-y-3">
            <Tv className="h-9 w-9 text-studio-accent mx-auto" />
            <h2 className="text-lg font-semibold text-studio-ink">No YouTube Channel Connected</h2>
            <p className="text-sm text-studio-muted">
              Connect your YouTube channel on Channel Studio to compare upload cycle gaps and top content performance.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink"
            >
              Connect Channel <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : videos.length < 2 ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface p-10 text-center space-y-2">
            <Timer className="h-8 w-8 text-studio-accent mx-auto" />
            <h2 className="text-base font-semibold text-studio-ink">Need at Least 2 Uploads to Compare</h2>
            <p className="text-xs text-studio-muted">
              {refreshing
                ? "Fetching your latest YouTube videos and upload timestamps..."
                : "Refresh your catalog after publishing at least two videos to inspect upload cycle gaps and top content comparisons."}
            </p>
          </div>
        ) : (
          <>
            {/* KPI Summary Row */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <SummaryKpi
                label="Last Two Upload Gap"
                value={latestGap ? latestGap.formattedGap : "—"}
                sub={
                  latestGap
                    ? latestGap.cadenceStatus === "faster"
                      ? `Faster than ${snapshot?.averageDaysBetweenUploads ?? 0}d channel avg`
                      : latestGap.cadenceStatus === "slower"
                        ? `Slower than ${snapshot?.averageDaysBetweenUploads ?? 0}d channel avg`
                        : `On pace with ${snapshot?.averageDaysBetweenUploads ?? 0}d avg`
                    : "Need timestamps"
                }
                icon={<Timer className="h-4 w-4 text-studio-accent" />}
              />
              <SummaryKpi
                label="Avg Channel Cadence"
                value={`${snapshot?.averageDaysBetweenUploads ?? 0} days`}
                sub={`Across ${videos.length} fetched uploads`}
                icon={<CalendarClock className="h-4 w-4 text-studio-pulse" />}
              />
              <SummaryKpi
                label="Latest vs Previous Views"
                value={
                  lastTwoViewsMetric?.deltaPct !== null && lastTwoViewsMetric?.deltaPct !== undefined
                    ? `${lastTwoViewsMetric.deltaPct >= 0 ? "+" : ""}${lastTwoViewsMetric.deltaPct}%`
                    : "—"
                }
                sub={`${chronological[0].views.toLocaleString()} vs ${chronological[1].views.toLocaleString()} views`}
                icon={
                  (lastTwoViewsMetric?.deltaPct ?? 0) >= 0 ? (
                    <TrendingUp className="h-4 w-4 text-studio-emerald" />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-studio-rose" />
                  )
                }
              />
              <SummaryKpi
                label="Top Content Peak"
                value={rankedByViews[0] ? `${rankedByViews[0].views.toLocaleString()} views` : "—"}
                sub={rankedByViews[0]?.title || "No top video"}
                icon={<Crown className="h-4 w-4 text-studio-amber" />}
              />
            </section>

            {/* Section 1: Last Two Uploads Analytics Comparison & Gap Callout */}
            {lastTwoComparison && (
              <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="inline-flex items-center gap-2 text-base font-bold text-studio-ink">
                      <GitCompare className="h-4 w-4 text-studio-accent" />
                      Last Two Uploads Comparison (#1 Latest vs #2 Previous)
                    </h2>
                    <p className="text-xs text-studio-muted mt-0.5">
                      Direct analytics comparison between your two most recent uploads and the exact cycle gap separating them.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-studio-accent/35 bg-studio-accent/10 px-3 py-1.5 font-semibold text-studio-accent">
                      <Timer className="h-3.5 w-3.5" />
                      Cycle Gap: {lastTwoComparison.gapBetweenFormatted}
                    </span>
                    {longFormGap && (
                      <span className="rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-studio-muted">
                        Long-Form Gap: <strong className="text-studio-ink">{longFormGap}</strong>
                      </span>
                    )}
                    {shortsGap && (
                      <span className="rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-studio-muted">
                        Shorts Gap: <strong className="text-studio-ink">{shortsGap}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <ComparisonGrid
                  comparison={lastTwoComparison}
                  leftBadge="LATEST (#1)"
                  rightBadge="PREVIOUS (#2)"
                />
              </section>
            )}

            {/* Section 2: Upload Cycle Gaps Timeline (Recent Uploads) */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="inline-flex items-center gap-2 text-base font-bold text-studio-ink">
                    <CalendarClock className="h-4 w-4 text-studio-pulse" />
                    Upload Cycle Gaps History ({uploadGaps.length} Intervals)
                  </h2>
                  <p className="text-xs text-studio-muted mt-0.5">
                    Time gap between consecutive uploads compared against your {snapshot?.averageDaysBetweenUploads ?? 0}-day channel average.
                  </p>
                </div>
                <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 font-mono text-[11px] text-studio-muted">
                  Channel Avg: <strong className="text-studio-ink">{snapshot?.averageDaysBetweenUploads ?? 0}d</strong>
                </span>
              </div>

              <div className="space-y-2.5">
                {pagedGaps.items.map((gap) => {
                  const pct = Math.max(6, Math.round((gap.gapHours / maxGapHours) * 100));
                  const statusColor =
                    gap.cadenceStatus === "faster"
                      ? "bg-studio-emerald/15 text-studio-emerald border-studio-emerald/35"
                      : gap.cadenceStatus === "slower"
                        ? "bg-studio-rose/15 text-studio-rose border-studio-rose/35"
                        : "bg-studio-accent/15 text-studio-accent border-studio-accent/35";
                  const barColor =
                    gap.cadenceStatus === "faster"
                      ? "bg-studio-emerald"
                      : gap.cadenceStatus === "slower"
                        ? "bg-studio-rose"
                        : "bg-studio-accent";

                  return (
                    <div
                      key={`${gap.newerVideo.videoId}-${gap.olderVideo.videoId}`}
                      className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-studio-muted">#{gap.index}</span>
                          <Link
                            href={`/videos/${gap.olderVideo.videoId}`}
                            className="font-medium text-studio-muted hover:text-studio-ink truncate max-w-[240px]"
                          >
                            {gap.olderVideo.title}
                          </Link>
                          <ArrowRight className="h-3 w-3 text-studio-muted shrink-0" />
                          <Link
                            href={`/videos/${gap.newerVideo.videoId}`}
                            className="font-semibold text-studio-ink hover:text-studio-accent truncate max-w-[260px]"
                          >
                            {gap.newerVideo.title}
                          </Link>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 font-mono">
                          <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusColor}`}>
                            {gap.cadenceStatus === "faster"
                              ? "FASTER CADENCE"
                              : gap.cadenceStatus === "slower"
                                ? "LONGER GAP"
                                : "ON PACE"}
                          </span>
                          <span className="font-bold text-studio-ink">{gap.formattedGap}</span>
                        </div>
                      </div>

                      <div className="h-2 w-full rounded-full bg-studio-border/60 overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>

                      <div className="flex flex-wrap items-center justify-between text-[11px] font-mono text-studio-muted">
                        <span>
                          {gap.olderVideo.publishedAt?.slice(0, 10) || "—"} &rarr;{" "}
                          {gap.newerVideo.publishedAt?.slice(0, 10) || "—"}
                        </span>
                        <span>
                          {gap.gapDays}d ({gap.deltaFromAvgDays >= 0 ? `+${gap.deltaFromAvgDays}d` : `${gap.deltaFromAvgDays}d`} vs avg) &bull; New upload:{" "}
                          <strong className="text-studio-ink">{gap.newerVideo.views.toLocaleString()} views</strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <PaginationBar
                page={pagedGaps.page}
                totalPages={pagedGaps.totalPages}
                totalItems={pagedGaps.totalItems}
                startIndex={pagedGaps.startIndex}
                endIndex={pagedGaps.endIndex}
                onPageChange={setGapPage}
              />
            </section>

            {/* Section 3: Top Content Comparison */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="inline-flex items-center gap-2 text-base font-bold text-studio-ink">
                    <Crown className="h-4 w-4 text-studio-amber" />
                    Top Content Comparison
                  </h2>
                  <p className="text-xs text-studio-muted mt-0.5">
                    Benchmark your top-performing videos side by side—compare #1 vs #2, Top Long-Form vs Top Short, or Top #1 vs your Latest Upload.
                  </p>
                </div>

                <div className="inline-flex flex-wrap rounded-xl border border-studio-border bg-studio-bg p-1 gap-1">
                  {(
                    [
                      { id: "top_pair", label: "Top #1 vs #2" },
                      { id: "format_leaders", label: "Top Long vs Top Short" },
                      { id: "top_vs_latest", label: "Top #1 vs Latest" },
                      { id: "custom", label: "Custom Pick" },
                    ] as Array<{ id: TopComparisonPreset; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTopPreset(tab.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        topPreset === tab.id
                          ? "bg-studio-accent text-studio-accent-ink"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {topPreset === "custom" && (
                <div className="grid gap-3 md:grid-cols-2 rounded-xl border border-studio-border bg-studio-bg p-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-studio-muted mb-1">
                      Video A
                    </label>
                    <select
                      value={customLeftId}
                      onChange={(e) => setCustomLeftId(e.target.value)}
                      className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                    >
                      {rankedByViews.map((v) => (
                        <option key={v.videoId} value={v.videoId}>
                          [{v.shortVideo ? "SHORT" : "LONG"}] {v.title} ({v.views.toLocaleString()} views)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-studio-muted mb-1">
                      Video B
                    </label>
                    <select
                      value={customRightId}
                      onChange={(e) => setCustomRightId(e.target.value)}
                      className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                    >
                      {rankedByViews.map((v) => (
                        <option key={v.videoId} value={v.videoId}>
                          [{v.shortVideo ? "SHORT" : "LONG"}] {v.title} ({v.views.toLocaleString()} views)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {topComparison && (
                <ComparisonGrid
                  comparison={topComparison}
                  leftBadge={topSelection.leftLabel}
                  rightBadge={topSelection.rightLabel}
                />
              )}

              {/* Top 5 Content Leaderboard */}
              <div className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-studio-muted">
                    <Flame className="h-3.5 w-3.5 text-studio-amber" />
                    Top 5 Content Comparison Leaderboard
                  </h3>
                  <span className="font-mono text-[11px] text-studio-muted">
                    Scaled vs #1 ({rankedByViews[0]?.views.toLocaleString() ?? 0} views)
                  </span>
                </div>

                <div className="space-y-2.5">
                  {rankedByViews.slice(0, 5).map((v, idx) => {
                    const topViews = Math.max(1, rankedByViews[0]?.views ?? 1);
                    const pctOfTop = Math.max(4, Math.round((v.views / topViews) * 100));
                    const engRate = v.views > 0 ? ((v.ratingCount / v.views) * 100).toFixed(2) : "0.00";
                    return (
                      <div
                        key={v.videoId}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-studio-border bg-studio-surface p-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-studio-amber">#{idx + 1}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                v.shortVideo
                                  ? "bg-studio-rose/15 text-studio-rose"
                                  : "bg-studio-accent/15 text-studio-accent"
                              }`}
                            >
                              {v.shortVideo ? "SHORT" : "LONG"}
                            </span>
                            <Link
                              href={`/videos/${v.videoId}`}
                              className="font-semibold text-studio-ink hover:text-studio-accent truncate"
                            >
                              {v.title}
                            </Link>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-studio-border/60 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-studio-amber"
                              style={{ width: `${pctOfTop}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 font-mono text-xs text-studio-muted">
                          <span className="text-studio-ink font-semibold">{v.views.toLocaleString()} views</span>
                          <span>{engRate}% eng</span>
                          <Link
                            href={`/videos/${v.videoId}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:border-studio-accent"
                          >
                            <Wand2 className="h-3 w-3 text-studio-accent" />
                            Inspect
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </StudioShell>
  );
}

function ComparisonGrid({
  comparison,
  leftBadge,
  rightBadge,
}: {
  comparison: HeadToHeadComparison;
  leftBadge: string;
  rightBadge: string;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <VideoSummaryCard summary={comparison.left} badge={leftBadge} accent="accent" />
        <VideoSummaryCard summary={comparison.right} badge={rightBadge} accent="pulse" />
      </div>

      {/* Head-to-Head Metric Bars */}
      <div className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-studio-muted">
            <BarChart3 className="h-3.5 w-3.5 text-studio-accent" />
            Side-by-Side Analytics Delta
          </span>
          <span className="font-mono text-[11px] text-studio-muted">
            Publish Gap: <strong className="text-studio-ink">{comparison.gapBetweenFormatted}</strong>
          </span>
        </div>

        <div className="space-y-3">
          {comparison.metrics.map((m) => {
            const maxVal = Math.max(1e-6, m.leftValue, m.rightValue);
            const leftPct = Math.max(4, Math.round((m.leftValue / maxVal) * 100));
            const rightPct = Math.max(4, Math.round((m.rightValue / maxVal) * 100));
            return (
              <div key={m.label} className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-studio-ink">{m.label}</span>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className={m.winner === "left" ? "font-bold text-studio-emerald" : "text-studio-ink"}>
                      {m.leftDisplay}
                    </span>
                    <span className="text-studio-muted">vs</span>
                    <span className={m.winner === "right" ? "font-bold text-studio-emerald" : "text-studio-muted"}>
                      {m.rightDisplay}
                    </span>
                    {m.deltaPct !== null && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          (m.higherIsBetter ? m.deltaPct >= 0 : m.deltaPct <= 0)
                            ? "bg-studio-emerald/15 text-studio-emerald"
                            : "bg-studio-amber/15 text-studio-amber"
                        }`}
                      >
                        {m.deltaPct >= 0 ? `+${m.deltaPct}%` : `${m.deltaPct}%`}
                      </span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-1.5 rounded-full bg-studio-border/60 overflow-hidden">
                    <div className="h-full rounded-full bg-studio-accent" style={{ width: `${leftPct}%` }} />
                  </div>
                  <div className="h-1.5 rounded-full bg-studio-border/60 overflow-hidden">
                    <div className="h-full rounded-full bg-studio-pulse" style={{ width: `${rightPct}%` }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {comparison.takeaways.length > 0 && (
          <div className="border-t border-studio-border/80 pt-3 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
              Comparison Insights
            </p>
            <ul className="list-disc pl-4 space-y-1 text-xs text-studio-ink/90">
              {comparison.takeaways.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function VideoSummaryCard({
  summary,
  badge,
  accent,
}: {
  summary: HeadToHeadComparison["left"];
  badge: string;
  accent: "accent" | "pulse";
}) {
  const v: ChannelVideoDto = summary.video;
  return (
    <div className="rounded-xl border border-studio-border bg-studio-bg p-4 flex flex-col justify-between gap-3">
      <div className="flex items-start gap-3">
        {v.thumbnailUrl && (
          <Link href={`/videos/${v.videoId}`} className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={v.thumbnailUrl}
              alt={v.title}
              className="h-20 w-32 rounded-lg border border-studio-border object-cover"
            />
          </Link>
        )}
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                accent === "accent"
                  ? "bg-studio-accent/15 text-studio-accent border border-studio-accent/35"
                  : "bg-studio-pulse/15 text-studio-pulse border border-studio-pulse/35"
              }`}
            >
              {badge}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                v.shortVideo ? "bg-studio-rose/15 text-studio-rose" : "bg-studio-elevated text-studio-ink"
              }`}
            >
              {v.shortVideo ? "SHORT" : "LONG VIDEO"}
            </span>
            <span className="font-mono text-[11px] text-studio-muted">
              {v.publishedAt ? v.publishedAt.slice(0, 10) : "—"}
            </span>
          </div>

          <Link
            href={`/videos/${v.videoId}`}
            className="block text-sm font-semibold text-studio-ink hover:text-studio-accent line-clamp-2"
          >
            {v.title}
          </Link>

          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-studio-muted">
            <span className="inline-flex items-center gap-1 text-studio-ink">
              <Eye className="h-3.5 w-3.5 text-studio-pulse" />
              {summary.views.toLocaleString()}
            </span>
            <span>{summary.viewsPerDay.toLocaleString()} views/d</span>
            <span>{summary.engagementRatePct.toFixed(2)}% eng</span>
            <span className={summary.isTitleCrisp ? "text-studio-emerald" : "text-studio-amber"}>
              {summary.titleLength}ch title
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-studio-border/70 pt-2.5">
        <a
          href={v.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 text-[11px] text-studio-muted hover:text-studio-ink"
        >
          <ExternalLink className="h-3 w-3" />
          Watch
        </a>
        <Link
          href={`/thumbnail-studio?videoId=${v.videoId}`}
          className="inline-flex items-center gap-1 rounded-lg border border-studio-pulse/40 bg-studio-pulse/10 px-2.5 py-1 text-[11px] font-medium text-studio-pulse hover:bg-studio-pulse/20"
        >
          <ImageIcon className="h-3 w-3" />
          Thumbnails
        </Link>
        <Link
          href={`/videos/${v.videoId}`}
          className="inline-flex items-center gap-1 rounded-lg bg-studio-accent px-2.5 py-1 text-[11px] font-semibold text-studio-accent-ink hover:opacity-90"
        >
          <Wand2 className="h-3 w-3" />
          Optimize
        </Link>
      </div>
    </div>
  );
}

function SummaryKpi({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-studio-border bg-studio-surface p-3.5">
      <div className="flex items-center justify-between text-[11px] text-studio-muted">
        <span>{label}</span>
        {icon}
      </div>
      <p className="mt-1.5 font-mono text-lg sm:text-xl font-bold text-studio-ink truncate">{value}</p>
      <p className="mt-0.5 text-[10px] text-studio-muted truncate">{sub}</p>
    </div>
  );
}
