"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  DollarSign,
  ExternalLink,
  Eye,
  Film,
  MessageSquare,
  Scissors,
  ThumbsUp,
  Tv,
  Users,
} from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingState } from "@/components/LoadingState";
import { PaginationBar } from "@/components/PaginationBar";
import { computeFormatLikesStats, computeLiveStatsSummary } from "@/lib/liveStats";
import { paginateItems } from "@/lib/pagination";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

type LiveLikesFormatTab = "all" | "videos" | "shorts";
type LiveLikesSortMode = "likes" | "recent";

export default function LiveStatsPage() {
  const {
    user,
    channel,
    snapshot,
    aiStatus,
    loading,
    loadingSnapshot: refreshing,
    error: workspaceError,
  } = useStudioWorkspace();

  const [formatTab, setFormatTab] = useState<LiveLikesFormatTab>("all");
  const [sortMode, setSortMode] = useState<LiveLikesSortMode>("likes");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const error = workspaceError;
  const summary = useMemo(() => computeLiveStatsSummary(snapshot), [snapshot]);
  const formatLikes = useMemo(() => computeFormatLikesStats(snapshot), [snapshot]);

  const filteredVideos = useMemo(() => {
    const base = snapshot?.videos ?? [];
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
  }, [snapshot?.videos, formatTab, sortMode]);

  useEffect(() => {
    setPage(1);
  }, [formatTab, sortMode]);

  const paged = useMemo(
    () => paginateItems(filteredVideos, page, pageSize),
    [filteredVideos, page, pageSize]
  );

  if (loading) {
    return <StudioLoadingState />;
  }

  const blocks = [
    {
      label: "Live Subscribers",
      value: summary.subscribersDisplay,
      icon: Users,
      accentClass: "text-studio-emerald",
      subtext: null as string | null,
    },
    {
      label: "Live Views",
      value: summary.viewsDisplay,
      icon: Eye,
      accentClass: "text-studio-accent",
      subtext: null as string | null,
    },
    {
      label: "Live Likes",
      value: summary.likesDisplay,
      icon: ThumbsUp,
      accentClass: "text-studio-rose",
      subtext: `Videos: ${formatLikes.longLikesDisplay} (avg ${formatLikes.avgLongLikesDisplay}) · Shorts: ${formatLikes.shortLikesDisplay} (avg ${formatLikes.avgShortLikesDisplay})`,
    },
    {
      label: "Live Money Earned",
      value: summary.moneyEarnedDisplay,
      icon: DollarSign,
      accentClass: "text-studio-amber",
      subtext: null as string | null,
    },
    {
      label: "Live Comments",
      value: summary.commentsDisplay,
      icon: MessageSquare,
      accentClass: "text-studio-pulse",
      subtext: null as string | null,
    },
  ];

  const totalVideosCount = (snapshot?.videos ?? []).length;

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Live Stats"
      pageSubtitle={channel?.youtubeUrl || undefined}
      headerActions={
        channel ? (
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-studio-emerald/35 bg-studio-emerald/10 px-2.5 py-1.5 text-[11px] font-semibold text-studio-emerald">
            <span className="h-2 w-2 rounded-full bg-studio-emerald animate-pulse" />
            Live
          </span>
        ) : undefined
      }
    >
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 py-8 space-y-6">
        {error && (
          <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-sm text-studio-rose">
            {error}
          </div>
        )}

        {!channel ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface p-10 text-center">
            <Tv className="h-8 w-8 text-studio-accent mx-auto mb-3" />
            <p className="text-sm font-medium text-studio-ink mb-4">
              Connect your YouTube channel first to view live stats.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink"
            >
              Go to Channel Studio
            </Link>
          </div>
        ) : (
          <>
            <section
              aria-label="Live channel stats"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6"
            >
              {blocks.map((block) => {
                const Icon = block.icon;
                return (
                  <div
                    key={block.label}
                    className="rounded-2xl border border-studio-border bg-studio-surface p-6 sm:p-7 flex flex-col justify-between gap-4 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
                        {block.label}
                      </span>
                      <Icon className={`h-5 w-5 shrink-0 ${block.accentClass}`} />
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-3xl sm:text-4xl font-bold tracking-tight text-studio-ink font-mono tabular-nums break-all">
                        {refreshing && !snapshot ? "..." : block.value}
                      </p>
                      {block.subtext && (
                        <p className="text-[11px] font-mono text-studio-muted">
                          {block.subtext}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>

            <section
              aria-label="Live likes per video and Short"
              className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-studio-ink">
                    Live Likes per Video &amp; Short
                  </h2>
                  <p className="mt-0.5 text-xs text-studio-muted">
                    Compare likes and like-to-view engagement across individual uploads and Shorts.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-studio-border bg-studio-bg p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setFormatTab("all")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        formatTab === "all"
                          ? "bg-studio-accent text-white"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      All ({totalVideosCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormatTab("videos")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        formatTab === "videos"
                          ? "bg-studio-accent text-white"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      Videos ({formatLikes.longVideosCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormatTab("shorts")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        formatTab === "shorts"
                          ? "bg-studio-accent text-white"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      Shorts ({formatLikes.shortsCount})
                    </button>
                  </div>

                  <select
                    aria-label="Sort live likes list"
                    value={sortMode}
                    onChange={(event) => setSortMode(event.target.value as LiveLikesSortMode)}
                    className="rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink outline-none focus:border-studio-accent"
                  >
                    <option value="likes">Most Liked</option>
                    <option value="recent">Latest Published</option>
                  </select>
                </div>
              </div>

              {paged.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-6 text-center text-xs text-studio-muted">
                  No uploads match this filter in the current channel snapshot.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {paged.items.map((video) => {
                    const likeRate =
                      video.views > 0
                        ? ((video.ratingCount / video.views) * 100).toFixed(2)
                        : "0.00";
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
                              {video.shortVideo ? "Short" : "Video"}
                            </span>
                            <Link
                              href={`/videos/${video.videoId}`}
                              className="truncate text-sm font-semibold text-studio-ink hover:text-studio-accent hover:underline"
                            >
                              {video.title}
                            </Link>
                          </div>
                          <p className="text-[11px] font-mono text-studio-muted tabular-nums">
                            Views: {video.views.toLocaleString("en-US")} &bull; Like rate: {likeRate}%
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <p className="inline-flex items-center gap-1.5 text-base font-bold font-mono tabular-nums text-studio-rose">
                              <ThumbsUp className="h-3.5 w-3.5" />
                              {video.ratingCount.toLocaleString("en-US")}
                            </p>
                            <p className="text-[10px] uppercase tracking-wider text-studio-muted">
                              Likes
                            </p>
                          </div>
                          {video.url && (
                            <a
                              href={video.url}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Open ${video.title} on YouTube`}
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
        )}
      </main>
    </StudioShell>
  );
}
