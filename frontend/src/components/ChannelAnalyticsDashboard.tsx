"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Calendar,
  ExternalLink,
  Eye,
  Film,
  Flame,
  Instagram,
  Search,
  ThumbsUp,
  TrendingUp,
  Users,
  Wand2,
} from "lucide-react";
import { groupItemsWeekly } from "@/lib/graphSeries";
import { GraphRangeButtons } from "@/components/GraphRangeButtons";
import { PaginationBar } from "@/components/PaginationBar";
import {
  getPlatformUiMeta,
  formatCompactCount,
} from "@/lib/platformConfig";
import { safeHttpUrl } from "@/lib/safeUrl";
import {
  computeFormatMetrics,
  formatAvgDeltaPct,
  formatVideoDuration,
  getTitleLimitForVideo,
} from "@/lib/formatMetrics";
import {
  filterVideosByDateRange,
  getGraphDateRangeLabel,
  type GraphDateRange,
} from "@/lib/graphDateRange";
import { instagramUsesPlayMetrics } from "@/lib/instagramAnalytics";
import { paginateItems } from "@/lib/pagination";
import {
  ChannelSnapshotDto,
  ChannelVideoDto,
  InstagramOverviewResponse,
} from "@/types/api";

interface ChannelAnalyticsDashboardProps {
  snapshot: ChannelSnapshotDto;
  onPackageVideo?: (video: ChannelVideoDto) => void;
  showVideoList?: boolean;
  platform?: "youtube" | "instagram";
  instagramOverview?: InstagramOverviewResponse | null;
}

type SortKey = "newest" | "most_viewed" | "least_viewed" | "most_engaged";
type FormatFilter = "all" | "long" | "short";

export function ChannelAnalyticsDashboard({
  snapshot,
  showVideoList = true,
  platform = "youtube",
  instagramOverview = null,
}: ChannelAnalyticsDashboardProps) {
  const isInstagram = platform === "instagram";
  const usesPlays = !isInstagram || instagramUsesPlayMetrics(instagramOverview);
  const platformMeta = getPlatformUiMeta(platform, usesPlays);
  const metricTitle = platformMeta.metricTitle;
  const metricWord = platformMeta.metricWord;
  const longLabel = platformMeta.longFormatLabel;
  const shortLabel = platformMeta.shortFormatLabel;
  const longShortBadge = platformMeta.longBadge;
  const shortBadge = platformMeta.shortBadge;
  const shortSingular = platformMeta.shortSingular;
  const longSingular = platformMeta.longSingular;
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredCumIdx, setHoveredCumIdx] = useState<number | null>(null);
  const [graphRange, setGraphRange] = useState<GraphDateRange>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  const handleGraphRangeChange = (next: GraphDateRange) => {
    setGraphRange(next);
    setHoveredIdx(null);
    setHoveredCumIdx(null);
  };

  const graphVideos = useMemo(() => {
    const filtered = filterVideosByDateRange(snapshot.videos, graphRange);
    if (graphRange !== "all") {
      return filtered;
    }
    return groupItemsWeekly(
      filtered,
      (v) => v.publishedAt,
      (weekItems, weekLabel, weekKey) => ({
        ...weekItems[0],
        videoId: weekKey,
        title: `Week of ${weekLabel} (${weekItems.length} uploads)`,
        publishedAt: `${weekKey}T00:00:00Z`,
        views: weekItems.reduce((s, x) => s + x.views, 0),
        likes: weekItems.reduce((s, x) => s + x.likes, 0),
        comments: weekItems.reduce((s, x) => s + x.comments, 0),
      })
    );
  }, [snapshot.videos, graphRange]);

  // Chronological order (oldest -> newest) for time-series charts
  const chronologicalVideos = useMemo(() => {
    return [...graphVideos].sort((a, b) =>
      (a.publishedAt || "").localeCompare(b.publishedAt || "")
    );
  }, [graphVideos]);

  // Cumulative views series (Total + Long-Form + Shorts)
  const cumulativeSeries = useMemo(() => {
    let running = 0;
    let runningLong = 0;
    let runningShort = 0;
    return chronologicalVideos.map((v) => {
      running += v.views;
      if (v.shortVideo) {
        runningShort += v.views;
      } else {
        runningLong += v.views;
      }
      return {
        video: v,
        cumulative: running,
        cumulativeLong: runningLong,
        cumulativeShort: runningShort,
      };
    });
  }, [chronologicalVideos]);

  // Top 5 performers
  const topVideos = useMemo(() => {
    return [...graphVideos].sort((a, b) => b.views - a.views).slice(0, 5);
  }, [graphVideos]);

  // Format-separated metrics (Shorts vs Long-Form)
  const longMetrics = useMemo(
    () => computeFormatMetrics(graphVideos.filter((v) => !v.shortVideo), "long"),
    [graphVideos]
  );
  const shortMetrics = useMemo(
    () => computeFormatMetrics(graphVideos.filter((v) => v.shortVideo), "short"),
    [graphVideos]
  );

  // Title length health (format-aware: <=60ch Long, <=50ch Shorts)
  const titleHealth = useMemo(() => {
    const optimal = graphVideos.filter(
      (v) => v.titleLength <= getTitleLimitForVideo(v)
    ).length;
    const truncated = graphVideos.length - optimal;
    return { optimal, truncated };
  }, [graphVideos]);

  // Filtered & sorted table rows
  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = snapshot.videos.filter((v) => {
      if (formatFilter === "short" && !v.shortVideo) return false;
      if (formatFilter === "long" && v.shortVideo) return false;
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
        case "newest":
        default:
          return (b.publishedAt || "").localeCompare(a.publishedAt || "");
      }
    });
  }, [snapshot.videos, searchQuery, sortBy, formatFilter]);

  const avgViews = Math.max(1, snapshot.averageViews);
  const graphTotalViews = useMemo(
    () => graphVideos.reduce((acc, v) => acc + v.views, 0),
    [graphVideos]
  );
  const graphLongCount = longMetrics.count;
  const graphShortCount = shortMetrics.count;
  const graphAvgRaw = graphVideos.length > 0 ? graphTotalViews / graphVideos.length : 0;
  const maxViews = Math.max(1, ...graphVideos.map((v) => v.views));

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, formatFilter, sortBy, snapshot.channelId, snapshot.videos.length]);

  const pagedVideos = useMemo(
    () => paginateItems(filteredVideos, currentPage, pageSize),
    [filteredVideos, currentPage, pageSize]
  );
  const maxCumulative = Math.max(
    1,
    cumulativeSeries.length > 0 ? cumulativeSeries[cumulativeSeries.length - 1].cumulative : 1
  );

  const hoveredVideo =
    hoveredIdx !== null && chronologicalVideos[hoveredIdx]
      ? chronologicalVideos[hoveredIdx]
      : null;

  return (
    <div className="space-y-5">
      {/* Channel Header */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {safeHttpUrl(snapshot.avatarUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={safeHttpUrl(snapshot.avatarUrl)}
                alt={snapshot.channelTitle}
                className="h-12 w-12 rounded-full border border-studio-border object-cover"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-studio-accent/15 border border-studio-accent/30 text-studio-accent font-bold">
                {snapshot.channelTitle.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-studio-ink">{snapshot.channelTitle}</h2>
                {snapshot.subscriberText && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      isInstagram
                        ? "border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200"
                        : "border-studio-accent/35 bg-studio-accent/10 text-studio-accent"
                    }`}
                  >
                    {isInstagram ? (
                      <Instagram className="h-3 w-3" />
                    ) : (
                      <Users className="h-3 w-3" />
                    )}
                    {snapshot.subscriberText}
                  </span>
                )}
                {snapshot.oauthAnalyticsSynced && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-studio-emerald/40 bg-studio-emerald/15 px-2.5 py-0.5 text-[11px] font-semibold text-studio-emerald">
                    {isInstagram
                      ? `IG Graph Sync (${instagramOverview?.mediaCount ?? snapshot.videoCount} media • ${(instagramOverview?.totalRecentLikes ?? 0).toLocaleString()} likes • ${(instagramOverview?.totalRecentComments ?? 0).toLocaleString()} comments • ${instagramOverview?.totalReelsPublishedFromStudio ?? 0} Studio Reels)`
                      : `OAuth Sync (${snapshot.videoCount} videos${
                          (snapshot.totalWatchTimeHours ?? 0) > 0
                            ? ` • ${snapshot.totalWatchTimeHours}h watch time`
                            : ""
                        }${
                          (snapshot.totalSubscribersGained ?? 0) > 0
                            ? ` • +${snapshot.totalSubscribersGained} subs`
                            : ""
                        })`}
                  </span>
                )}
              </div>
              <a
                href={safeHttpUrl(snapshot.channelUrl) ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-0.5 inline-flex items-center gap-1 text-xs text-studio-pulse hover:underline font-mono"
              >
                {snapshot.channelUrl}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={isInstagram ? "/shorts-queue" : "/video-analytics"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-medium text-studio-ink hover:border-studio-pulse"
            >
              {isInstagram ? (
                <>
                  <Instagram className="h-3.5 w-3.5 text-fuchsia-400" />
                  Shorts Queue ({instagramOverview?.totalReelsPublishedFromStudio ?? 0} Reels)
                </>
              ) : (
                <>
                  <Film className="h-3.5 w-3.5 text-studio-pulse" />
                  Video Analytics ({snapshot.videoCount})
                </>
              )}
            </Link>
          </div>
        </div>

        {snapshot.channelDescription && (
          <p className="mt-3 line-clamp-2 text-xs text-studio-muted leading-relaxed">
            {snapshot.channelDescription}
          </p>
        )}
      </section>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard
          label={isInstagram ? "Recent Media" : "Fetched Videos"}
          value={String(snapshot.videoCount)}
          sub={
            isInstagram && instagramOverview?.mediaCount != null
              ? `${instagramOverview.mediaCount.toLocaleString()} total posts`
              : "Latest catalog"
          }
          icon={
            isInstagram ? (
              <Instagram className="h-3.5 w-3.5 text-fuchsia-400" />
            ) : (
              <Film className="h-3.5 w-3.5 text-studio-accent" />
            )
          }
        />
        <KpiCard
          label={`Total ${metricTitle}`}
          value={formatCompactCount(snapshot.totalViews)}
          sub={
            isInstagram
              ? `${(instagramOverview?.totalRecentLikes ?? 0).toLocaleString()} likes • ${(instagramOverview?.totalRecentComments ?? 0).toLocaleString()} cmts`
              : "Across catalog"
          }
          icon={<Eye className="h-3.5 w-3.5 text-studio-pulse" />}
        />
        <KpiCard
          label={`Avg ${metricTitle} / ${isInstagram ? "Post" : "Video"}`}
          value={formatCompactCount(Math.round(snapshot.averageViews))}
          sub={`Median ${formatCompactCount(snapshot.medianViews)}`}
          icon={<BarChart3 className="h-3.5 w-3.5 text-studio-emerald" />}
        />
        <KpiCard
          label={isInstagram ? "Top Post Peak" : "Top Video Peak"}
          value={formatCompactCount(snapshot.maxViews)}
          sub={`${(snapshot.maxViews / avgViews).toFixed(1)}x avg`}
          icon={<Flame className="h-3.5 w-3.5 text-studio-rose" />}
        />
        <KpiCard
          label={isInstagram ? "Post Cadence" : "Upload Cadence"}
          value={
            snapshot.averageDaysBetweenUploads > 0
              ? `${snapshot.averageDaysBetweenUploads}d`
              : "—"
          }
          sub={isInstagram ? "Avg days / post" : "Avg days / upload"}
          icon={<Calendar className="h-3.5 w-3.5 text-studio-amber" />}
        />
        <KpiCard
          label="Format Mix"
          value={
            isInstagram
              ? `${snapshot.shortsCount}R / ${snapshot.longFormCount}F`
              : `${snapshot.longFormCount}L / ${snapshot.shortsCount}S`
          }
          sub={isInstagram ? "Reels vs Feed" : "Long vs Shorts"}
          icon={<TrendingUp className="h-3.5 w-3.5 text-studio-accent" />}
        />
      </div>

      {snapshot.videos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface/50 p-8 text-center text-sm text-studio-muted">
          {isInstagram
            ? "No recent Instagram Reels or media posts were returned yet for this account."
            : "Could not fetch public recent videos for this channel URL yet. Check that the channel handle is valid and public, then use the Refresh button in the header."}
        </div>
      ) : (
        <>
          {/* Graphs Grid */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Graph 1: Views per Video Bar Chart + Avg Benchmark */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-studio-ink">
                    {metricTitle} per {isInstagram ? "Post" : "Upload"} ({getGraphDateRangeLabel(graphRange)})
                  </h3>
                  <p className="text-[11px] text-studio-muted">
                    Hover or tap any bar to compare against its own format average ({longLabel} vs {shortLabel})
                  </p>
                </div>
                <GraphRangeButtons value={graphRange} onChange={handleGraphRangeChange} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-border bg-studio-bg px-2.5 py-0.5 text-[11px] text-studio-ink">
                  <span className="h-2.5 w-2.5 rounded-sm bg-studio-accent" />
                  {longLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-border bg-studio-bg px-2.5 py-0.5 text-[11px] text-studio-ink">
                  <span className="h-2.5 w-2.5 rounded-sm bg-studio-rose" />
                  {shortLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-amber/40 bg-studio-bg px-2.5 py-0.5 font-mono text-[11px] text-studio-amber">
                  <span className="w-3 border-t-2 border-dashed border-studio-amber" />
                  Overall Avg: {formatCompactCount(Math.round(graphAvgRaw))}
                </span>
                {longMetrics.count > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-accent/40 bg-studio-bg px-2.5 py-0.5 font-mono text-[11px] text-studio-accent">
                    <span className="w-3 border-t-2 border-dashed border-studio-accent" />
                    {longSingular} Avg: {formatCompactCount(Math.round(longMetrics.avgViews))}
                  </span>
                )}
                {shortMetrics.count > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-rose/40 bg-studio-bg px-2.5 py-0.5 font-mono text-[11px] text-studio-rose">
                    <span className="w-3 border-t-2 border-dotted border-studio-rose" />
                    {shortSingular} Avg: {formatCompactCount(Math.round(shortMetrics.avgViews))}
                  </span>
                )}
              </div>

              {chronologicalVideos.length === 0 ? (
                <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-8 text-center text-xs text-studio-muted">
                  No uploads published in {getGraphDateRangeLabel(graphRange)}. Switch to 28 Days or All to inspect earlier uploads.
                </div>
              ) : (
              <div className="relative h-44 sm:h-52 w-full pt-2">
                <svg viewBox="0 0 600 190" className="h-full w-full overflow-hidden">
                  {/* Gridlines */}
                  {[0.25, 0.5, 0.75, 1].map((pct) => {
                    const y = 160 - pct * 140;
                    return (
                      <g key={pct}>
                        <line
                          x1={36}
                          y1={y}
                          x2={590}
                          y2={y}
                          stroke="rgb(var(--studio-border))"
                          strokeDasharray="3 3"
                          strokeWidth={1}
                        />
                        <text
                          x={0}
                          y={y + 4}
                          fill="rgb(var(--studio-muted))"
                          fontSize="10"
                          fontFamily="monospace"
                        >
                          {formatCompactCount(Math.round(maxViews * pct))}
                        </text>
                      </g>
                    );
                  })}

                  {/* Average benchmark lines (Overall, Long-Form, Shorts) */}
                  {[
                    {
                      key: "overall",
                      label: "Overall",
                      value: graphAvgRaw,
                      color: "rgb(var(--studio-amber))",
                      dash: "5 4",
                      anchorX: 40,
                      anchor: "start" as const,
                      show: graphVideos.length > 0,
                    },
                    {
                      key: "long",
                      label: `${longSingular} Avg`,
                      value: longMetrics.avgViews,
                      color: "rgb(var(--studio-accent))",
                      dash: "7 3",
                      anchorX: 315,
                      anchor: "middle" as const,
                      show: longMetrics.count > 0,
                    },
                    {
                      key: "short",
                      label: `${shortSingular} Avg`,
                      value: shortMetrics.avgViews,
                      color: "rgb(var(--studio-rose))",
                      dash: "2 3",
                      anchorX: 588,
                      anchor: "end" as const,
                      show: shortMetrics.count > 0,
                    },
                  ]
                    .filter((ref) => ref.show)
                    .map((ref) => {
                      const rawY = 160 - (ref.value / maxViews) * 140;
                      const y = Math.max(18, Math.min(158, rawY));
                      return (
                        <g key={ref.key}>
                          <line
                            x1={36}
                            y1={y}
                            x2={590}
                            y2={y}
                            stroke={ref.color}
                            strokeDasharray={ref.dash}
                            strokeWidth={1.6}
                          />
                          <text
                            x={ref.anchorX}
                            y={Math.max(13, y - 4)}
                            textAnchor={ref.anchor}
                            fill={ref.color}
                            fontSize="9"
                            fontWeight="700"
                            fontFamily="monospace"
                          >
                            {ref.label} ({formatCompactCount(Math.round(ref.value))})
                          </text>
                        </g>
                      );
                    })}

                  {/* Bars */}
                  {chronologicalVideos.map((v, idx) => {
                    const slotWidth = 548 / chronologicalVideos.length;
                    const barW = Math.max(10, Math.min(30, slotWidth * 0.68));
                    const x = 40 + idx * slotWidth + (slotWidth - barW) / 2;
                    const barH = Math.max(4, (v.views / maxViews) * 140);
                    const y = 160 - barH;
                    const fmtAvg = v.shortVideo ? shortMetrics.avgViews : longMetrics.avgViews;
                    const aboveFmtAvg = v.views >= fmtAvg;
                    const isHovered = hoveredIdx === idx;

                    return (
                      <g
                        key={v.videoId || idx}
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        onClick={() => setHoveredIdx(idx)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={barH}
                          rx={4}
                          fill={
                            v.shortVideo
                              ? "rgb(var(--studio-rose))"
                              : "rgb(var(--studio-accent))"
                          }
                          opacity={hoveredIdx === null ? (aboveFmtAvg ? 0.95 : 0.65) : isHovered ? 1 : 0.35}
                        />
                        <text
                          x={x + barW / 2}
                          y={176}
                          textAnchor="middle"
                          fill="rgb(var(--studio-muted))"
                          fontSize="9"
                          fontFamily="monospace"
                        >
                          {v.publishedAt ? v.publishedAt.slice(5, 10) : `#${idx + 1}`}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {hoveredVideo && (() => {
                  const fmtAvg = hoveredVideo.shortVideo
                    ? shortMetrics.avgViews
                    : longMetrics.avgViews;
                  const fmtDelta = formatAvgDeltaPct(hoveredVideo.views, fmtAvg);
                  return (
                    <div className="mt-1 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-studio-ink truncate min-w-0 flex-1">
                        <span
                          className={`mr-1.5 rounded px-1 py-0.5 text-[9px] font-bold ${
                            hoveredVideo.shortVideo
                              ? "bg-studio-rose/15 text-studio-rose"
                              : "bg-studio-accent/15 text-studio-accent"
                          }`}
                        >
                          {hoveredVideo.shortVideo ? shortBadge : longShortBadge}
                        </span>
                        {hoveredVideo.title}
                      </span>
                      <span className="font-mono text-studio-accent">
                        {hoveredVideo.views.toLocaleString()} {metricWord} (
                        {fmtDelta >= 0 ? "+" : ""}
                        {fmtDelta}% vs {hoveredVideo.shortVideo ? shortSingular : longSingular} avg)
                      </span>
                    </div>
                  );
                })()}
              </div>
              )}
            </section>

            {/* Graph 2: Cumulative View Momentum Area Chart */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-studio-ink">
                    Cumulative {metricTitle} Trajectory ({getGraphDateRangeLabel(graphRange)})
                  </h3>
                  <p className="text-[11px] text-studio-muted">
                    Total, {longLabel}, and {shortLabel} catalog growth curves from oldest to latest post
                  </p>
                </div>
                <GraphRangeButtons value={graphRange} onChange={handleGraphRangeChange} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-emerald/35 bg-studio-emerald/10 px-2.5 py-0.5 font-mono text-[11px] text-studio-emerald">
                  <span className="w-3 border-t-2 border-studio-emerald" />
                  Total: {graphTotalViews.toLocaleString()}
                </span>
                {longMetrics.count > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-accent/35 bg-studio-bg px-2.5 py-0.5 font-mono text-[11px] text-studio-accent">
                    <span className="w-3 border-t-2 border-studio-accent" />
                    {longSingular}: {longMetrics.totalViews.toLocaleString()}
                  </span>
                )}
                {shortMetrics.count > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-rose/35 bg-studio-bg px-2.5 py-0.5 font-mono text-[11px] text-studio-rose">
                    <span className="w-3 border-t-2 border-dashed border-studio-rose" />
                    {shortLabel}: {shortMetrics.totalViews.toLocaleString()}
                  </span>
                )}
              </div>

              {cumulativeSeries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-8 text-center text-xs text-studio-muted">
                  No uploads published in {getGraphDateRangeLabel(graphRange)}. Switch to 28 Days or All to see cumulative curves.
                </div>
              ) : (
              <div className="relative h-44 sm:h-52 w-full pt-2">
                <svg viewBox="0 0 600 190" className="h-full w-full overflow-hidden">
                  <defs>
                    <linearGradient id="cumulGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgb(var(--studio-emerald))" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="rgb(var(--studio-emerald))" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {[0.25, 0.5, 0.75, 1].map((pct) => {
                    const y = 160 - pct * 140;
                    return (
                      <g key={pct}>
                        <line
                          x1={42}
                          y1={y}
                          x2={590}
                          y2={y}
                          stroke="rgb(var(--studio-border))"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={0}
                          y={y + 4}
                          fill="rgb(var(--studio-muted))"
                          fontSize="10"
                          fontFamily="monospace"
                        >
                          {formatCompactCount(Math.round(maxCumulative * pct))}
                        </text>
                      </g>
                    );
                  })}

                  {cumulativeSeries.length > 0 && (() => {
                    const denom = Math.max(1, cumulativeSeries.length - 1);
                    const pts = cumulativeSeries.map((item, idx) => {
                      const x = cumulativeSeries.length === 1 ? 315 : 46 + (idx / denom) * 538;
                      return {
                        x,
                        yTotal: 160 - (item.cumulative / maxCumulative) * 140,
                        yLong: 160 - (item.cumulativeLong / maxCumulative) * 140,
                        yShort: 160 - (item.cumulativeShort / maxCumulative) * 140,
                        item,
                      };
                    });
                    const totalPoints = pts.map((p) => `${p.x},${p.yTotal}`).join(" ");
                    const longPoints = pts.map((p) => `${p.x},${p.yLong}`).join(" ");
                    const shortPoints = pts.map((p) => `${p.x},${p.yShort}`).join(" ");
                    const areaPoints = `46,160 ${totalPoints} ${pts[pts.length - 1].x},160`;

                    return (
                      <>
                        <polygon points={areaPoints} fill="url(#cumulGrad)" />
                        <polyline
                          fill="none"
                          stroke="rgb(var(--studio-emerald))"
                          strokeWidth={2.5}
                          strokeLinejoin="round"
                          points={totalPoints}
                        />
                        {longMetrics.count > 0 && (
                          <polyline
                            fill="none"
                            stroke="rgb(var(--studio-accent))"
                            strokeWidth={2}
                            strokeLinejoin="round"
                            points={longPoints}
                          />
                        )}
                        {shortMetrics.count > 0 && (
                          <polyline
                            fill="none"
                            stroke="rgb(var(--studio-rose))"
                            strokeWidth={2}
                            strokeDasharray="5 3"
                            strokeLinejoin="round"
                            points={shortPoints}
                          />
                        )}
                        {pts.map((p, i) => {
                          const active = hoveredCumIdx === i;
                          return (
                            <g
                              key={i}
                              onMouseEnter={() => setHoveredCumIdx(i)}
                              onMouseLeave={() => setHoveredCumIdx(null)}
                              className="cursor-pointer"
                            >
                              <circle
                                cx={p.x}
                                cy={p.yTotal}
                                r={active ? 4.5 : 3}
                                fill="rgb(var(--studio-surface))"
                                stroke="rgb(var(--studio-emerald))"
                                strokeWidth={2}
                              />
                              {longMetrics.count > 0 && (
                                <circle
                                  cx={p.x}
                                  cy={p.yLong}
                                  r={active ? 4 : 2.5}
                                  fill="rgb(var(--studio-surface))"
                                  stroke="rgb(var(--studio-accent))"
                                  strokeWidth={1.8}
                                />
                              )}
                              {shortMetrics.count > 0 && (
                                <circle
                                  cx={p.x}
                                  cy={p.yShort}
                                  r={active ? 4 : 2.5}
                                  fill="rgb(var(--studio-surface))"
                                  stroke="rgb(var(--studio-rose))"
                                  strokeWidth={1.8}
                                />
                              )}
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>

                {hoveredCumIdx !== null && cumulativeSeries[hoveredCumIdx] && (
                  <div className="mt-1 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-studio-ink truncate max-w-[300px]">
                      {cumulativeSeries[hoveredCumIdx].video.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                      <span className="text-studio-emerald">
                        Total: {cumulativeSeries[hoveredCumIdx].cumulative.toLocaleString()}
                      </span>
                      {longMetrics.count > 0 && (
                        <span className="text-studio-accent">
                          {longSingular}: {cumulativeSeries[hoveredCumIdx].cumulativeLong.toLocaleString()}
                        </span>
                      )}
                      {shortMetrics.count > 0 && (
                        <span className="text-studio-rose">
                          {shortLabel}: {cumulativeSeries[hoveredCumIdx].cumulativeShort.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
              )}
            </section>

            {/* Graph 3: Top Performers Comparison */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-studio-ink">
                  Top 5 Performing {isInstagram ? "Posts" : "Uploads"} ({getGraphDateRangeLabel(graphRange)})
                </h3>
                <GraphRangeButtons value={graphRange} onChange={handleGraphRangeChange} />
              </div>
              {topVideos.length === 0 ? (
                <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-6 text-center text-xs text-studio-muted">
                  No uploads in {getGraphDateRangeLabel(graphRange)}.
                </div>
              ) : (
              <div className="space-y-2.5">
                {topVideos.map((v, idx) => {
                  const pct = Math.max(6, Math.round((v.views / maxViews) * 100));
                  return (
                    <div key={v.videoId || idx} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-studio-ink">
                          #{idx + 1} {v.title}
                        </span>
                        <span className="shrink-0 font-mono text-studio-accent">
                          {formatCompactCount(v.views)} {metricWord}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-studio-bg border border-studio-border">
                        <div
                          className="h-full rounded-full bg-studio-accent transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </section>

            {/* Graph 4: Format Donut & Title Length Packaging Health */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-studio-ink">
                  Format Mix &amp; {isInstagram ? "Hook Caption" : "Title Length"} Health ({getGraphDateRangeLabel(graphRange)})
                </h3>
                <GraphRangeButtons value={graphRange} onChange={handleGraphRangeChange} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                {/* Donut Chart */}
                <div className="flex items-center gap-4">
                  {(() => {
                    const total = Math.max(1, graphVideos.length);
                    const longPct = (graphLongCount / total) * 100;
                    const r = 34;
                    const circ = 2 * Math.PI * r;
                    const longDash = (longPct / 100) * circ;
                    return (
                      <svg viewBox="0 0 90 90" className="h-24 w-24 shrink-0">
                        <circle
                          cx="45"
                          cy="45"
                          r={r}
                          fill="transparent"
                          stroke={graphVideos.length === 0 ? "rgb(var(--studio-border))" : "rgb(var(--studio-rose))"}
                          strokeWidth="12"
                        />
                        {graphVideos.length > 0 && (
                          <circle
                            cx="45"
                            cy="45"
                            r={r}
                            fill="transparent"
                            stroke="rgb(var(--studio-accent))"
                            strokeWidth="12"
                            strokeDasharray={`${longDash} ${circ}`}
                            transform="rotate(-90 45 45)"
                          />
                        )}
                        <text
                          x="45"
                          y="49"
                          textAnchor="middle"
                          fill="rgb(var(--studio-ink))"
                          fontSize="12"
                          fontWeight="bold"
                        >
                          {graphVideos.length}
                        </text>
                      </svg>
                    );
                  })()}
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-studio-accent shrink-0" />
                      <span className="text-studio-ink">
                        {longLabel}: <strong>{graphLongCount}</strong>
                        {longMetrics.count > 0 && (
                          <span className="ml-1.5 font-mono text-[11px] text-studio-muted">
                            (avg {formatCompactCount(Math.round(longMetrics.avgViews))}
                            {!isInstagram ? `, ${longMetrics.avgEngagementPct}% eng` : ""})
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-studio-rose shrink-0" />
                      <span className="text-studio-ink">
                        {shortLabel}: <strong>{graphShortCount}</strong>
                        {shortMetrics.count > 0 && (
                          <span className="ml-1.5 font-mono text-[11px] text-studio-muted">
                            (avg {formatCompactCount(Math.round(shortMetrics.avgViews))}
                            {!isInstagram ? `, ${shortMetrics.avgEngagementPct}% eng` : ""})
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Mobile Title Length Health */}
                <div className="space-y-2.5 rounded-xl border border-studio-border bg-studio-bg p-3.5">
                  <p className="text-xs font-semibold text-studio-ink">
                    {isInstagram
                      ? "Reel Hook Limits (<=50ch before ...more)"
                      : "Mobile Title Limits (<=60ch Long / <=50ch Shorts)"}
                  </p>
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-studio-surface">
                    <div
                      className="bg-studio-emerald"
                      style={{
                        width: `${Math.round(
                          (titleHealth.optimal / Math.max(1, graphVideos.length)) * 100
                        )}%`,
                      }}
                    />
                    <div
                      className="bg-studio-amber"
                      style={{
                        width: `${Math.round(
                          (titleHealth.truncated / Math.max(1, graphVideos.length)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-studio-muted">
                    <span className="text-studio-emerald">
                      {titleHealth.optimal} crisp (&le;60ch)
                    </span>
                    <span className="text-studio-amber">
                      {titleHealth.truncated} truncated (&gt;60ch)
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Full Video List (shown when showVideoList is true) */}
          {showVideoList && (
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-studio-ink">
                  {isInstagram
                    ? `Recent Instagram Media (${filteredVideos.length})`
                    : `Fetched Channel Videos (${filteredVideos.length})`}
                </h3>
                <p className="text-xs text-studio-muted">
                  {isInstagram
                    ? "Live Instagram Reels and Feed posts sorted by plays, interactions, or recency."
                    : "Click any video title, thumbnail, or Optimize & Copy to inspect its details and copy suggested YouTube Studio updates."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <div className="relative w-full sm:w-44">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-studio-muted" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter titles..."
                    className="w-full rounded-xl border border-studio-border bg-studio-bg pl-8 pr-3 py-1.5 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                </div>

                <select
                  value={formatFilter}
                  onChange={(e) => setFormatFilter(e.target.value as FormatFilter)}
                  className="flex-1 sm:flex-none rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                >
                  <option value="all">All Formats</option>
                  <option value="long">{longLabel}</option>
                  <option value="short">{shortLabel}</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="flex-1 sm:flex-none rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                >
                  <option value="newest">Newest First</option>
                  <option value="most_viewed">Most {metricTitle}</option>
                  <option value="least_viewed">Lowest {metricTitle}</option>
                  <option value="most_engaged">Most Interactions</option>
                </select>
              </div>
            </div>

            <div className="space-y-2.5">
              {pagedVideos.items.map((video) => {
                const formatAvg = video.shortVideo ? shortMetrics.avgViews : longMetrics.avgViews;
                const deltaPct = formatAvgDeltaPct(video.views, formatAvg);
                const aboveAvg = video.views >= formatAvg;
                const titleLimit = getTitleLimitForVideo(video);
                const durText = formatVideoDuration(video.durationSeconds);

                return (
                  <div
                    key={video.videoId || video.url}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-studio-border bg-studio-bg p-3 transition hover:border-studio-accent/50"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start gap-3 min-w-0 flex-1">
                      {safeHttpUrl(video.thumbnailUrl) && (
                        isInstagram ? (
                          <a
                            href={safeHttpUrl(video.url) ?? "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 w-full sm:w-auto"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={safeHttpUrl(video.thumbnailUrl)}
                              alt={video.title}
                              className="w-full sm:w-28 aspect-video sm:aspect-auto sm:h-16 rounded-lg border border-studio-border object-cover transition hover:border-fuchsia-400"
                            />
                          </a>
                        ) : (
                          <Link href={`/videos/${video.videoId}`} className="shrink-0 w-full sm:w-auto">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={safeHttpUrl(video.thumbnailUrl)}
                              alt={video.title}
                              className="w-full sm:w-28 aspect-video sm:aspect-auto sm:h-16 rounded-lg border border-studio-border object-cover transition hover:border-studio-accent"
                            />
                          </Link>
                        )
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              video.shortVideo
                                ? "bg-studio-rose/15 text-studio-rose"
                                : "bg-studio-accent/15 text-studio-accent"
                            }`}
                          >
                            {video.shortVideo ? shortBadge : longShortBadge}
                          </span>
                          <span className="font-mono text-[11px] text-studio-muted">
                            {video.publishedAt ? video.publishedAt.slice(0, 10) : "—"}
                          </span>
                          {durText !== "—" && (
                            <span className="font-mono text-[10px] text-studio-ink">
                              {durText}
                            </span>
                          )}
                          <span
                            className={`font-mono text-[10px] ${
                              video.titleLength <= titleLimit ? "text-studio-emerald" : "text-studio-amber"
                            }`}
                          >
                            {video.titleLength}/{titleLimit}ch
                          </span>
                        </div>

                        {isInstagram ? (
                          <a
                            href={safeHttpUrl(video.url) ?? "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block text-sm font-semibold text-studio-ink line-clamp-1 hover:text-fuchsia-300 transition"
                          >
                            {video.title}
                          </a>
                        ) : (
                          <Link
                            href={`/videos/${video.videoId}`}
                            className="block text-sm font-semibold text-studio-ink line-clamp-1 hover:text-studio-accent transition"
                          >
                            {video.title}
                          </Link>
                        )}

                        <div className="flex flex-wrap items-center gap-3 text-xs text-studio-muted">
                          <span className="inline-flex items-center gap-1 font-mono text-studio-ink">
                            <Eye className="h-3.5 w-3.5 text-studio-pulse" />
                            {video.views.toLocaleString()} {metricWord}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-mono ${
                              aboveAvg
                                ? "bg-studio-emerald/15 text-studio-emerald"
                                : "bg-studio-amber/15 text-studio-amber"
                            }`}
                          >
                            {aboveAvg ? `+${deltaPct}%` : `${deltaPct}%`} vs {video.shortVideo ? shortSingular : longSingular} avg
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            <ThumbsUp className="h-3 w-3 text-studio-accent" />
                            {video.ratingCount.toLocaleString()}
                            {isInstagram
                              ? ` (${video.commentsCount ?? 0} cmts)`
                              : ` (${video.views > 0 ? ((video.ratingCount / video.views) * 100).toFixed(2) : "0.00"}%)`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto shrink-0">
                      <a
                        href={safeHttpUrl(video.url) ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5 text-xs text-studio-muted hover:text-studio-ink"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {isInstagram ? "Open Reel" : "Watch"}
                      </a>
                      {!isInstagram && (
                        <Link
                          href={`/videos/${video.videoId}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-studio-accent px-3 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90"
                        >
                          <Wand2 className="h-3.5 w-3.5" />
                          Optimize &amp; Copy
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationBar
              page={pagedVideos.page}
              totalPages={pagedVideos.totalPages}
              totalItems={pagedVideos.totalItems}
              startIndex={pagedVideos.startIndex}
              endIndex={pagedVideos.endIndex}
              pageSize={pagedVideos.pageSize}
              pageSizeOptions={[6, 10, 20]}
              onPageChange={setCurrentPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setCurrentPage(1);
              }}
            />
          </section>
          )}
        </>
      )}
    </div>
  );
}

function KpiCard({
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
      <p className="mt-1.5 font-mono text-xl font-bold text-studio-ink">{value}</p>
      <p className="mt-0.5 text-[10px] text-studio-muted">{sub}</p>
    </div>
  );
}
