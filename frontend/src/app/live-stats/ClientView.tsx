"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  DollarSign,
  ExternalLink,
  Eye,
  Film,
  Instagram,
  MessageSquare,
  Scissors,
  ThumbsUp,
  Users,
} from "lucide-react";
import { MetricSummaryGrid, type MetricSummaryItem } from "@/components/MetricSummaryGrid";
import { PaginationBar } from "@/components/PaginationBar";
import { PlatformConnectPrompt } from "@/components/PlatformConnectPrompt";
import { PlatformTabs } from "@/components/PlatformTabs";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { StudioLoadingState } from "@/components/LoadingState";
import { StudioShell } from "@/components/StudioShell";
import {
  buildInstagramChannelSnapshot,
  cleanInstagramHandle,
  instagramUsesPlayMetrics,
} from "@/lib/instagramAnalytics";
import { computeFormatLikesStats, computeLiveStatsSummary, formatLiveCount } from "@/lib/liveStats";
import { paginateItems } from "@/lib/pagination";
import type { CreatorPlatform } from "@/lib/platformConfig";
import { safeHttpUrl } from "@/lib/safeUrl";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";
import type { ChannelSnapshotDto } from "@/types/api";

type LiveLikesFormatTab = "all" | "videos" | "shorts";
type LiveLikesSortMode = "likes" | "recent";

export default function LiveStatsPage() {
  const {
    user,
    channel,
    snapshot,
    instagramOverview,
    loadingInstagram,
    aiStatus,
    loading,
    loadingSnapshot: refreshing,
    error: workspaceError,
  } = useStudioWorkspace();

  const [platform, setPlatform] = useState<CreatorPlatform>("youtube");
  const [formatTab, setFormatTab] = useState<LiveLikesFormatTab>("all");
  const [sortMode, setSortMode] = useState<LiveLikesSortMode>("likes");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#instagram") {
      setPlatform("instagram");
    }
  }, []);

  const igSnapshot = useMemo(
    () =>
      instagramOverview?.connected
        ? buildInstagramChannelSnapshot(instagramOverview)
        : null,
    [instagramOverview]
  );
  const igHandle = cleanInstagramHandle(instagramOverview?.username);
  const igUsesPlays = useMemo(
    () => instagramUsesPlayMetrics(instagramOverview),
    [instagramOverview]
  );

  const summary = useMemo(() => computeLiveStatsSummary(snapshot), [snapshot]);
  const formatLikes = useMemo(() => computeFormatLikesStats(snapshot), [snapshot]);

  const activeSnapshot: ChannelSnapshotDto | null =
    platform === "instagram" ? igSnapshot : snapshot;

  const activeFormatCounts = useMemo(() => {
    const videos = activeSnapshot?.videos ?? [];
    const shorts = videos.filter((v) => v.shortVideo).length;
    return {
      total: videos.length,
      longs: videos.length - shorts,
      shorts,
    };
  }, [activeSnapshot]);

  const filteredVideos = useMemo(() => {
    const base = activeSnapshot?.videos ?? [];
    const scoped =
      formatTab === "shorts"
        ? base.filter((v) => v.shortVideo)
        : formatTab === "videos"
          ? base.filter((v) => !v.shortVideo)
          : [...base];

    return [...scoped].sort((a, b) => {
      if (sortMode === "likes") {
        const diff = (b.ratingCount ?? 0) - (a.ratingCount ?? 0);
        if (diff !== 0) return diff;
      }
      return (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "");
    });
  }, [activeSnapshot?.videos, formatTab, sortMode]);

  useEffect(() => {
    setPage(1);
  }, [platform, formatTab, sortMode]);

  const paged = useMemo(
    () => paginateItems(filteredVideos, page, pageSize),
    [filteredVideos, page, pageSize]
  );

  if (loading) {
    return <StudioLoadingState />;
  }

  const youtubeKpis: MetricSummaryItem[] = [
    {
      label: "Live Subscribers",
      value: refreshing && !snapshot ? "..." : summary.subscribersDisplay,
      icon: <Users className="h-4 w-4 text-studio-emerald" />,
      valueClassName: "text-studio-emerald",
    },
    {
      label: "Live Views",
      value: refreshing && !snapshot ? "..." : summary.viewsDisplay,
      icon: <Eye className="h-4 w-4 text-studio-accent" />,
    },
    {
      label: "Live Likes",
      value: refreshing && !snapshot ? "..." : summary.likesDisplay,
      sub: `Videos: ${formatLikes.longLikesDisplay} · Shorts: ${formatLikes.shortLikesDisplay}`,
      icon: <ThumbsUp className="h-4 w-4 text-studio-rose" />,
      valueClassName: "text-studio-rose",
    },
    {
      label: "Est. Earnings",
      value: refreshing && !snapshot ? "..." : summary.moneyEarnedDisplay,
      icon: <DollarSign className="h-4 w-4 text-studio-amber" />,
      valueClassName: "text-studio-amber",
    },
    {
      label: "Live Comments",
      value: refreshing && !snapshot ? "..." : summary.commentsDisplay,
      icon: <MessageSquare className="h-4 w-4 text-studio-pulse" />,
      valueClassName: "text-studio-pulse",
    },
  ];

  const instagramKpis: MetricSummaryItem[] = instagramOverview
    ? [
        {
          label: "Followers",
          value: formatLiveCount(instagramOverview.followersCount),
          sub: igHandle ? `@${igHandle}` : "Connected profile",
          icon: <Users className="h-4 w-4 text-fuchsia-400" />,
        },
        {
          label: igUsesPlays ? "Recent Plays / Views" : "Recent Interactions",
          value: igUsesPlays
            ? formatLiveCount(instagramOverview.totalRecentPlays)
            : formatLiveCount(
                (instagramOverview.totalRecentLikes ?? 0) +
                  (instagramOverview.totalRecentComments ?? 0)
              ),
          icon: <Eye className="h-4 w-4 text-studio-emerald" />,
          valueClassName: "text-studio-emerald",
        },
        {
          label: "Recent Likes",
          value: formatLiveCount(instagramOverview.totalRecentLikes),
          sub: "Across recent posts",
          icon: <ThumbsUp className="h-4 w-4 text-fuchsia-400" />,
          valueClassName: "text-fuchsia-300",
        },
        {
          label: "Published Posts",
          value: formatLiveCount(instagramOverview.mediaCount),
          sub: `${instagramOverview.totalReelsPublishedFromStudio} Reels via Studio`,
          icon: <Instagram className="h-4 w-4 text-studio-amber" />,
        },
        {
          label: "Recent Comments",
          value: formatLiveCount(instagramOverview.totalRecentComments),
          icon: <MessageSquare className="h-4 w-4 text-studio-pulse" />,
          valueClassName: "text-studio-pulse",
        },
      ]
    : [];

  const renderLiveFeed = (targetPlatform: CreatorPlatform) => {
    const isIg = targetPlatform === "instagram";
    const items = isIg ? instagramKpis : youtubeKpis;

    if (!isIg && !channel) {
      return (
        <PlatformConnectPrompt
          platform="youtube"
          featureName="real-time YouTube subscribers, views, likes, and comments"
        />
      );
    }

    if (isIg && (!instagramOverview?.connected || !igSnapshot)) {
      return loadingInstagram && !instagramOverview ? (
        <div className="rounded-2xl border border-studio-border bg-studio-surface p-8 text-center text-xs text-studio-muted">
          Loading live Instagram metrics...
        </div>
      ) : (
        <PlatformConnectPrompt
          platform="instagram"
          featureName="live Instagram followers, Reel likes, comments, and plays"
        />
      );
    }

    return (
      <>
        <MetricSummaryGrid items={items} columns={5} />

        {isIg && instagramOverview?.note && (
          <div className="rounded-xl border border-studio-amber/40 bg-studio-amber/10 px-4 py-2.5 text-xs text-studio-amber">
            {instagramOverview.note}
          </div>
        )}

        <section
          aria-label={isIg ? "Live engagement per Instagram Reel" : "Live likes per video and Short"}
          className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-studio-ink">
                {isIg
                  ? "Live Engagement per Reel & Post"
                  : "Live Likes per Video & Short"}
              </h2>
              <p className="mt-0.5 text-xs text-studio-muted">
                Compare likes and engagement rate across individual uploads to see which topics
                resonate most.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SegmentedTabs
                label="Filter content format"
                value={formatTab}
                onChange={setFormatTab}
                items={[
                  {
                    id: "all",
                    label: `All (${activeFormatCounts.total})`,
                    tone: isIg ? "fuchsia" : "accent",
                  },
                  {
                    id: "videos",
                    label: `${isIg ? "Feed" : "Videos"} (${activeFormatCounts.longs})`,
                    tone: isIg ? "fuchsia" : "accent",
                  },
                  {
                    id: "shorts",
                    label: `${isIg ? "Reels" : "Shorts"} (${activeFormatCounts.shorts})`,
                    tone: isIg ? "fuchsia" : "accent",
                  },
                ]}
              />

              <select
                aria-label="Sort live engagement list"
                value={sortMode}
                onChange={(event) => setSortMode(event.target.value as LiveLikesSortMode)}
                className="rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-medium text-studio-ink outline-none focus:border-studio-accent"
              >
                <option value="likes">Most Liked / Engaged</option>
                <option value="recent">Latest Published</option>
              </select>
            </div>
          </div>

          {paged.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-6 text-center text-xs text-studio-muted">
              No uploads match this filter in the current snapshot.
            </div>
          ) : (
            <div className="space-y-2.5">
              {paged.items.map((video) => {
                const likeRate =
                  video.views > 0
                    ? ((video.ratingCount / video.views) * 100).toFixed(2)
                    : null;
                const safeExternal = safeHttpUrl(video.url);
                return (
                  <div
                    key={video.videoId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-studio-border bg-studio-bg px-4 py-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                            video.shortVideo
                              ? "border-studio-rose/40 bg-studio-rose/10 text-studio-rose"
                              : "border-studio-accent/40 bg-studio-accent/10 text-studio-accent"
                          }`}
                        >
                          {video.shortVideo ? (
                            <Scissors className="h-2.5 w-2.5" />
                          ) : (
                            <Film className="h-2.5 w-2.5" />
                          )}
                          {video.shortVideo
                            ? isIg
                              ? "Reel"
                              : "Short"
                            : isIg
                            ? "Feed"
                            : "Video"}
                        </span>
                        {isIg ? (
                          <span className="truncate text-sm font-semibold text-studio-ink">
                            {video.title}
                          </span>
                        ) : (
                          <Link
                            href={`/videos/${video.videoId}`}
                            className="truncate text-sm font-semibold text-studio-ink hover:text-studio-accent hover:underline"
                          >
                            {video.title}
                          </Link>
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-studio-muted tabular-nums">
                        {isIg && !igUsesPlays ? "Interactions" : "Views"}:{" "}
                        {video.views.toLocaleString("en-US")}
                        {likeRate ? ` • Engagement: ${likeRate}%` : ""}
                        {video.commentsCount != null
                          ? ` • Comments: ${video.commentsCount.toLocaleString("en-US")}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p
                          className={`inline-flex items-center gap-1.5 text-base font-bold font-mono tabular-nums ${
                            isIg ? "text-fuchsia-300" : "text-studio-rose"
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                          {video.ratingCount.toLocaleString("en-US")}
                        </p>
                        <p className="text-[10px] uppercase tracking-wider text-studio-muted">
                          {isIg ? "Interactions" : "Likes"}
                        </p>
                      </div>
                      {safeExternal && (
                        <a
                          href={safeExternal}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${video.title}`}
                          className="rounded-lg border border-studio-border bg-studio-surface p-2 text-studio-muted transition hover:border-studio-accent hover:text-studio-ink"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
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
                pageSize={pageSize}
                pageSizeOptions={[10, 25, 50]}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            </div>
          )}
        </section>
      </>
    );
  };

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Live Stats"
      pageSubtitle={
        platform === "instagram"
          ? igHandle
            ? `Instagram @${igHandle}`
            : "Live Instagram Metrics"
          : channel?.youtubeUrl || "Live YouTube Metrics"
      }
      headerActions={
        channel || instagramOverview?.connected ? (
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-studio-emerald/35 bg-studio-emerald/10 px-2.5 py-1.5 text-[11px] font-semibold text-studio-emerald">
            <span className="h-2 w-2 rounded-full bg-studio-emerald animate-pulse" />
            Live
          </span>
        ) : undefined
      }
    >
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 sm:px-6 py-4 sm:py-6 space-y-5">
        {workspaceError && (
          <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-sm text-studio-rose">
            {workspaceError}
          </div>
        )}

        <PlatformTabs
          platform={platform}
          onChange={setPlatform}
          youtubeBadge={channel ? summary.subscribersDisplay : null}
          instagramBadge={
            instagramOverview?.connected ? (igHandle ? `@${igHandle}` : "Connected") : null
          }
          youtubePanel={renderLiveFeed("youtube")}
          instagramPanel={renderLiveFeed("instagram")}
        />
      </main>
    </StudioShell>
  );
}
