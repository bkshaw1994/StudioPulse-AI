"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  ExternalLink,
  Eye,
  Flame,
  Globe,
  MessageSquare,
  Radio,
  Search,
  Sparkles,
  ThumbsUp,
  Timer,
  TrendingUp,
  Tv,
  Users,
  Video,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { HydrationSafeDateTime } from "@/components/HydrationSafeDateTime";
import { StudioLoadingState } from "@/components/LoadingState";
import { PaginationBar } from "@/components/PaginationBar";
import { StudioShell } from "@/components/StudioShell";
import {
  extractBroadcastVideos,
  formatBroadcastDuration,
  getBroadcastDurationSeconds,
  getBroadcastStartIso,
  recommendBestLiveSessionTime,
  summarizeLiveBroadcasts,
} from "@/lib/liveBroadcasts";
import { paginateItems } from "@/lib/pagination";
import { WEEKDAY_ORDER } from "@/lib/uploadSchedule";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setPreferredTimeZone } from "@/store/uiSlice";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

type BroadcastStatusFilter = "all" | "active" | "completed";
type BroadcastSortMode = "recent" | "views" | "likes" | "duration";

const COMMON_TIMEZONES = [
  { value: "", label: "Browser Local Timezone" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" },
  { value: "America/New_York", label: "America/New_York (ET)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PT)" },
  { value: "Europe/London", label: "Europe/London (UK)" },
  { value: "UTC", label: "UTC" },
];

export default function LiveBroadcastsPage() {
  const dispatch = useAppDispatch();
  const {
    user,
    channel,
    snapshot,
    aiStatus,
    loading,
    error: workspaceError,
  } = useStudioWorkspace();
  const selectedTz = useAppSelector((s) => s.ui.preferredTimeZone);

  const [statusFilter, setStatusFilter] = useState<BroadcastStatusFilter>("all");
  const [sortMode, setSortMode] = useState<BroadcastSortMode>("recent");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const handleTzChange = (tz: string) => {
    dispatch(setPreferredTimeZone(tz));
    try {
      window.localStorage.setItem("studiopulse_timezone", tz);
    } catch {
      // ignore
    }
  };

  const videos = useMemo(() => snapshot?.videos ?? [], [snapshot]);
  const allBroadcasts = useMemo(() => extractBroadcastVideos(videos), [videos]);
  const summary = useMemo(() => summarizeLiveBroadcasts(videos), [videos]);
  const liveAdvice = useMemo(
    () => recommendBestLiveSessionTime(videos, { timeZone: selectedTz || undefined }),
    [videos, selectedTz]
  );

  const filteredBroadcasts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const scoped = allBroadcasts.filter((b) => {
      const status = (b.liveBroadcastStatus ?? "").toLowerCase();
      if (statusFilter === "active") {
        if (status !== "live" && status !== "upcoming") return false;
      } else if (statusFilter === "completed") {
        if (status === "live" || status === "upcoming") return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        (b.descriptionSnippet ?? "").toLowerCase().includes(q)
      );
    });

    return [...scoped].sort((a, b) => {
      if (sortMode === "views") {
        return (b.views ?? 0) - (a.views ?? 0);
      }
      if (sortMode === "likes") {
        return (b.ratingCount ?? 0) - (a.ratingCount ?? 0);
      }
      if (sortMode === "duration") {
        return getBroadcastDurationSeconds(b) - getBroadcastDurationSeconds(a);
      }
      return getBroadcastStartIso(b).localeCompare(getBroadcastStartIso(a));
    });
  }, [allBroadcasts, statusFilter, search, sortMode]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, sortMode, search]);

  const paged = useMemo(
    () => paginateItems(filteredBroadcasts, page, pageSize),
    [filteredBroadcasts, page, pageSize]
  );

  const maxDayAvgViews = useMemo(
    () => Math.max(1, ...liveAdvice.recommendation.dayStats.map((d) => d.avgViews)),
    [liveAdvice]
  );
  const maxWinAvgViews = useMemo(
    () => Math.max(1, ...liveAdvice.recommendation.windowStats.map((w) => w.avgViews)),
    [liveAdvice]
  );

  const copyLivePlan = useMemo(() => {
    const rec = liveAdvice.recommendation;
    return [
      `StudioPulse Live Session Schedule (${liveAdvice.timeZone})`,
      `- Next Best Go-Live Slot: ${rec.nextUploadDisplay} (${rec.bestDayName} · ${rec.bestWindowLabel})`,
      `- Schedule Reminder / Setup Start: ${rec.publishLeadHourFormatted}`,
      `- Signal Basis: ${
        liveAdvice.basedOn === "past_broadcasts"
          ? `${liveAdvice.broadcastSampleSize} past broadcasted stream(s)`
          : liveAdvice.basedOn === "channel_audience"
            ? "Channel audience activity window"
            : "Peak evening watch benchmark"
      }`,
      `- Past Broadcast Summary: ${summary.totalBroadcasts} streams, ${summary.totalViews.toLocaleString("en-US")} total views, ${summary.totalLikes.toLocaleString("en-US")} likes`,
    ].join("\n");
  }, [liveAdvice, summary]);

  if (loading) {
    return <StudioLoadingState />;
  }

  const rec = liveAdvice.recommendation;
  const maxHeatViews = Math.max(1, ...rec.heatmap.map((c) => c.avgViews));

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Live Broadcasts & Go-Live Advisor"
      pageSubtitle={
        channel
          ? `${snapshot?.channelTitle || channel.title} • Broadcasted Streams & Best Live Session Time (${liveAdvice.timeZone})`
          : "Broadcasted Streams & Best Time to Go Live"
      }
      headerActions={
        <div className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1 text-xs">
          <Globe className="h-3.5 w-3.5 text-studio-accent" />
          <select
            aria-label="Live session timezone"
            value={selectedTz}
            onChange={(e) => handleTzChange(e.target.value)}
            className="bg-transparent text-xs text-studio-ink focus:outline-none"
          >
            {COMMON_TIMEZONES.map((tz) => (
              <option key={tz.value || "local"} value={tz.value} className="bg-studio-surface">
                {tz.label}
              </option>
            ))}
          </select>
        </div>
      }
    >
      <main className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 py-5 space-y-6">
        {workspaceError && (
          <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
            {workspaceError}
          </div>
        )}

        {!channel ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface p-10 text-center space-y-3">
            <Tv className="h-8 w-8 text-studio-accent mx-auto" />
            <h2 className="text-base font-bold text-studio-ink">Connect Your Channel First</h2>
            <p className="text-xs text-studio-muted">
              Connect your YouTube channel on Studio Home to inspect broadcasted videos and calculate your best go-live window.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink"
            >
              Go to Studio Home
            </Link>
          </div>
        ) : (
          <>
            {/* Summary Metrics */}
            <section
              aria-label="Broadcast summary metrics"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5"
            >
              <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-studio-muted flex items-center justify-between">
                  Broadcasts
                  <Radio className="h-3.5 w-3.5 text-studio-rose" />
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-studio-ink">
                  {summary.totalBroadcasts}
                </p>
                <p className="text-[10px] text-studio-muted">
                  {summary.liveNowCount > 0
                    ? `${summary.liveNowCount} Live now`
                    : `${summary.completedCount} completed`}
                </p>
              </div>

              <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-studio-muted flex items-center justify-between">
                  Stream Views
                  <Eye className="h-3.5 w-3.5 text-studio-accent" />
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-studio-ink">
                  {summary.totalViews.toLocaleString("en-US")}
                </p>
                <p className="text-[10px] text-studio-muted">
                  Avg {summary.avgViews.toLocaleString("en-US")} / stream
                </p>
              </div>

              <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-studio-muted flex items-center justify-between">
                  Stream Likes
                  <ThumbsUp className="h-3.5 w-3.5 text-studio-rose" />
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-studio-ink">
                  {summary.totalLikes.toLocaleString("en-US")}
                </p>
                <p className="text-[10px] text-studio-muted">
                  Across all streams
                </p>
              </div>

              <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-studio-muted flex items-center justify-between">
                  Stream Comments
                  <MessageSquare className="h-3.5 w-3.5 text-studio-pulse" />
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-studio-ink">
                  {summary.totalComments.toLocaleString("en-US")}
                </p>
                <p className="text-[10px] text-studio-muted">
                  Chat &amp; replay comments
                </p>
              </div>

              <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-studio-muted flex items-center justify-between">
                  Avg Stream Length
                  <Timer className="h-3.5 w-3.5 text-studio-amber" />
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-studio-ink">
                  {formatBroadcastDuration(summary.avgDurationSeconds)}
                </p>
                <p className="text-[10px] text-studio-muted">
                  Per session
                </p>
              </div>

              <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-studio-muted flex items-center justify-between">
                  Best Go-Live
                  <Flame className="h-3.5 w-3.5 text-studio-emerald" />
                </p>
                <p className="text-lg font-bold text-studio-emerald truncate">
                  {rec.bestDayName}
                </p>
                <p className="text-[11px] font-mono text-studio-ink">
                  {rec.bestTimeFormatted}
                </p>
              </div>
            </section>

            {/* Best Time to Do Live Session */}
            <section
              aria-label="Best time to go live advisor"
              className="rounded-2xl border border-studio-emerald/40 bg-studio-surface p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-studio-emerald/40 bg-studio-emerald/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-studio-emerald">
                      <Radio className="h-3 w-3" />
                      Best Time to Do Live Session
                    </span>
                    <span className="rounded-full border border-studio-border bg-studio-bg px-2.5 py-0.5 text-[10px] font-medium text-studio-muted">
                      {liveAdvice.basedOn === "past_broadcasts"
                        ? `Based on ${liveAdvice.broadcastSampleSize} broadcasted video(s)`
                        : liveAdvice.basedOn === "channel_audience"
                          ? "Based on channel audience peak window"
                          : "Benchmark fallback"}
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-bold text-studio-ink pt-1">
                    {rec.bestDayName} at {rec.bestTimeFormatted}
                  </h2>
                  <p className="text-xs text-studio-muted">
                    Next ideal go-live: <strong className="text-studio-ink">{rec.nextUploadDisplay}</strong> ({rec.daysFromNowLabel}) &bull; {rec.bestWindowLabel}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs">
                    <span className="text-studio-muted">Start Lobby / Test by: </span>
                    <strong className="font-mono text-studio-amber">{rec.publishLeadHourFormatted}</strong>
                  </div>
                  <CopyButton text={copyLivePlan} label="Copy Live Schedule" />
                </div>
              </div>

              <div className="rounded-xl border border-studio-amber/30 bg-studio-bg/70 p-3.5 flex items-start gap-2.5 text-xs">
                <Sparkles className="h-4 w-4 text-studio-amber shrink-0 mt-0.5" />
                <p className="text-studio-muted leading-relaxed">{rec.rationale}</p>
              </div>

              {/* Day of Week + Time Window Charts */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-xl border border-studio-border bg-studio-bg/60 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-studio-ink flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-studio-accent" />
                      Performance by Day of Week
                    </h3>
                    <span className="text-[11px] font-mono text-studio-muted">Avg Views</span>
                  </div>
                  <div className="space-y-2">
                    {rec.dayStats.map((day) => {
                      const pct = day.count > 0 ? Math.max(8, Math.round((day.avgViews / maxDayAvgViews) * 100)) : 0;
                      return (
                        <div key={day.dayIndex} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className={`font-medium ${day.isBest ? "text-studio-emerald font-bold" : "text-studio-ink"}`}>
                              {day.fullName} {day.isBest ? "★ Best" : ""}
                            </span>
                            <span className="font-mono text-[11px] text-studio-muted tabular-nums">
                              {day.count > 0
                                ? `${day.avgViews.toLocaleString("en-US")} avg · ${day.count} stream${day.count === 1 ? "" : "s"}`
                                : "No data"}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-studio-surface overflow-hidden">
                            <div
                              className={`h-full rounded-full ${day.isBest ? "bg-studio-emerald" : "bg-studio-accent/70"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-studio-border bg-studio-bg/60 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-studio-ink flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-studio-pulse" />
                      Performance by Time Window
                    </h3>
                    <span className="text-[11px] font-mono text-studio-muted">{liveAdvice.timeZone}</span>
                  </div>
                  <div className="space-y-2">
                    {rec.windowStats.map((win) => {
                      const pct = win.count > 0 ? Math.max(8, Math.round((win.avgViews / maxWinAvgViews) * 100)) : 0;
                      return (
                        <div key={win.id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className={`font-medium ${win.isBest ? "text-studio-emerald font-bold" : "text-studio-ink"}`}>
                              {win.label} ({win.shortRange}) {win.isBest ? "★" : ""}
                            </span>
                            <span className="font-mono text-[11px] text-studio-muted tabular-nums">
                              {win.count > 0
                                ? `${win.avgViews.toLocaleString("en-US")} avg · ${win.avgEngagementPct}% eng`
                                : "No data"}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-studio-surface overflow-hidden">
                            <div
                              className={`h-full rounded-full ${win.isBest ? "bg-studio-emerald" : "bg-studio-pulse/75"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Compact Day x Window Heatmap */}
              <div className="rounded-xl border border-studio-border bg-studio-bg/60 p-4 space-y-2.5 overflow-x-auto">
                <h3 className="text-xs font-bold uppercase tracking-wider text-studio-ink flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-studio-amber" />
                  Live Slot Heatmap (Day &times; Time Window)
                </h3>
                <table className="w-full min-w-[600px] text-[11px]">
                  <thead>
                    <tr className="text-studio-muted">
                      <th className="py-1.5 text-left font-medium">Day</th>
                      {rec.windowStats.map((w) => (
                        <th key={w.id} className="py-1.5 px-1 text-center font-medium">
                          <div>{w.label}</div>
                          <div className="text-[9px] opacity-75">{w.shortRange}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {WEEKDAY_ORDER.map((day) => (
                      <tr key={day.dayIndex} className="border-t border-studio-border/50">
                        <td className="py-1.5 font-semibold text-studio-ink">{day.shortName}</td>
                        {rec.windowStats.map((win) => {
                          const cell = rec.heatmap.find(
                            (c) => c.dayIndex === day.dayIndex && c.windowId === win.id
                          );
                          const ratio = cell && cell.count > 0 ? cell.avgViews / maxHeatViews : 0;
                          return (
                            <td key={win.id} className="p-1 text-center">
                              <div
                                title={
                                  cell && cell.count > 0
                                    ? `${day.fullName} · ${win.shortRange}: ${cell.avgViews.toLocaleString("en-US")} avg views across ${cell.count} session(s)`
                                    : `${day.fullName} · ${win.shortRange}: no sessions recorded`
                                }
                                className={`rounded-md border px-1.5 py-1 font-mono tabular-nums ${
                                  ratio >= 0.75
                                    ? "border-studio-emerald/50 bg-studio-emerald/20 text-studio-emerald font-bold"
                                    : ratio > 0
                                      ? "border-studio-accent/35 bg-studio-accent/15 text-studio-ink"
                                      : "border-studio-border/50 bg-studio-surface/60 text-studio-muted/60"
                                }`}
                              >
                                {cell && cell.count > 0 ? cell.avgViews.toLocaleString("en-US") : "—"}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Broadcasted Videos List with Full Details */}
            <section
              aria-label="Broadcasted videos list"
              className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="text-base font-bold text-studio-ink flex items-center gap-2">
                    <Video className="h-4 w-4 text-studio-rose" />
                    Broadcasted Videos ({allBroadcasts.length})
                  </h2>
                  <p className="mt-0.5 text-xs text-studio-muted">
                    Every broadcasted live stream with start/end timestamps, duration, views, likes, comments, and retention metrics.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-studio-border bg-studio-bg p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        statusFilter === "all"
                          ? "bg-studio-accent text-white"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      All ({allBroadcasts.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("active")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        statusFilter === "active"
                          ? "bg-studio-rose text-white"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      Live / Upcoming ({summary.liveNowCount + summary.upcomingCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("completed")}
                      className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                        statusFilter === "completed"
                          ? "bg-studio-emerald text-white"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      Completed ({summary.completedCount})
                    </button>
                  </div>

                  <label className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-studio-muted" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter broadcasts..."
                      className="rounded-xl border border-studio-border bg-studio-bg pl-8 pr-3 py-1.5 text-xs text-studio-ink outline-none focus:border-studio-accent"
                    />
                  </label>

                  <select
                    aria-label="Sort broadcasted videos"
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as BroadcastSortMode)}
                    className="rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink outline-none focus:border-studio-accent"
                  >
                    <option value="recent">Latest Broadcast</option>
                    <option value="views">Most Viewed</option>
                    <option value="likes">Most Liked</option>
                    <option value="duration">Longest Stream</option>
                  </select>
                </div>
              </div>

              {allBroadcasts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-8 text-center space-y-2">
                  <Radio className="h-7 w-7 text-studio-muted mx-auto" />
                  <p className="text-sm font-semibold text-studio-ink">No Broadcasted Videos Found Yet</p>
                  <p className="text-xs text-studio-muted max-w-lg mx-auto">
                    Your channel snapshot currently has no past, active, or scheduled YouTube live streams. Once you host or schedule a live broadcast, hit <strong>Refresh</strong> in the header to inspect full stream details here.
                  </p>
                </div>
              ) : paged.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-6 text-center text-xs text-studio-muted">
                  No broadcasts match your current search or filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {paged.items.map((stream) => {
                    const status = (stream.liveBroadcastStatus ?? "completed").toLowerCase();
                    const durSeconds = getBroadcastDurationSeconds(stream);
                    const likeRate =
                      stream.views > 0
                        ? ((stream.ratingCount / stream.views) * 100).toFixed(2)
                        : "0.00";
                    const watchHours = stream.watchTimeMinutes
                      ? (stream.watchTimeMinutes / 60).toFixed(1)
                      : null;

                    return (
                      <article
                        key={stream.videoId}
                        className="rounded-xl border border-studio-border bg-studio-bg p-4 flex flex-col md:flex-row gap-4"
                      >
                        <div className="w-full md:w-52 shrink-0">
                          <Link href={`/videos/${stream.videoId}`} className="block relative overflow-hidden rounded-lg border border-studio-border bg-studio-surface aspect-video">
                            {stream.thumbnailUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={stream.thumbnailUrl}
                                alt={stream.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-studio-muted">
                                <Radio className="h-6 w-6" />
                              </div>
                            )}
                            <span
                              className={`absolute top-2 left-2 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                status === "live"
                                  ? "bg-studio-rose text-white"
                                  : status === "upcoming"
                                    ? "bg-studio-amber text-black"
                                    : "bg-black/75 text-white"
                              }`}
                            >
                              {status === "live"
                                ? "LIVE NOW"
                                : status === "upcoming"
                                  ? "UPCOMING"
                                  : "BROADCAST"}
                            </span>
                            {durSeconds > 0 && (
                              <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] text-white">
                                {formatBroadcastDuration(durSeconds)}
                              </span>
                            )}
                          </Link>
                        </div>

                        <div className="flex-1 min-w-0 space-y-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                href={`/videos/${stream.videoId}`}
                                className="text-sm sm:text-base font-bold text-studio-ink hover:text-studio-accent hover:underline line-clamp-2"
                              >
                                {stream.title}
                              </Link>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-studio-muted">
                                {stream.actualStartTime && (
                                  <span>
                                    Started: <HydrationSafeDateTime value={stream.actualStartTime} />
                                  </span>
                                )}
                                {stream.actualEndTime && (
                                  <span>
                                    Ended: <HydrationSafeDateTime value={stream.actualEndTime} />
                                  </span>
                                )}
                                {!stream.actualStartTime && stream.scheduledStartTime && (
                                  <span>
                                    Scheduled: <HydrationSafeDateTime value={stream.scheduledStartTime} />
                                  </span>
                                )}
                                {!stream.actualStartTime && !stream.scheduledStartTime && stream.publishedAt && (
                                  <span>
                                    Published: <HydrationSafeDateTime value={stream.publishedAt} />
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <Link
                                href={`/videos/${stream.videoId}`}
                                className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:border-studio-accent"
                              >
                                Full Analytics
                              </Link>
                              {stream.url && (
                                <a
                                  href={stream.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:border-studio-accent"
                                >
                                  Watch
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>

                          {stream.descriptionSnippet && (
                            <p className="text-xs text-studio-muted line-clamp-2">
                              {stream.descriptionSnippet}
                            </p>
                          )}

                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-1">
                            <div className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5">
                              <p className="text-[10px] uppercase text-studio-muted flex items-center gap-1">
                                <Eye className="h-3 w-3 text-studio-accent" /> Views
                              </p>
                              <p className="font-mono text-xs font-bold text-studio-ink tabular-nums">
                                {(stream.views ?? 0).toLocaleString("en-US")}
                              </p>
                            </div>
                            <div className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5">
                              <p className="text-[10px] uppercase text-studio-muted flex items-center gap-1">
                                <ThumbsUp className="h-3 w-3 text-studio-rose" /> Likes
                              </p>
                              <p className="font-mono text-xs font-bold text-studio-ink tabular-nums">
                                {(stream.ratingCount ?? 0).toLocaleString("en-US")} ({likeRate}%)
                              </p>
                            </div>
                            <div className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5">
                              <p className="text-[10px] uppercase text-studio-muted flex items-center gap-1">
                                <MessageSquare className="h-3 w-3 text-studio-pulse" /> Comments
                              </p>
                              <p className="font-mono text-xs font-bold text-studio-ink tabular-nums">
                                {(stream.commentsCount ?? 0).toLocaleString("en-US")}
                              </p>
                            </div>
                            <div className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5">
                              <p className="text-[10px] uppercase text-studio-muted flex items-center gap-1">
                                <Timer className="h-3 w-3 text-studio-amber" /> Duration
                              </p>
                              <p className="font-mono text-xs font-bold text-studio-ink tabular-nums">
                                {formatBroadcastDuration(durSeconds)}
                              </p>
                            </div>
                            <div className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5">
                              <p className="text-[10px] uppercase text-studio-muted flex items-center gap-1">
                                <Users className="h-3 w-3 text-studio-emerald" />
                                {status === "live" ? "Live Viewers" : "Subs Gained"}
                              </p>
                              <p className="font-mono text-xs font-bold text-studio-ink tabular-nums">
                                {status === "live"
                                  ? (stream.concurrentViewers ?? 0).toLocaleString("en-US")
                                  : stream.subscribersGained
                                    ? `+${stream.subscribersGained.toLocaleString("en-US")}`
                                    : "—"}
                              </p>
                            </div>
                            <div className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5">
                              <p className="text-[10px] uppercase text-studio-muted flex items-center gap-1">
                                <Clock className="h-3 w-3 text-studio-accent" /> Watch Time
                              </p>
                              <p className="font-mono text-xs font-bold text-studio-ink tabular-nums">
                                {watchHours ? `${watchHours} hrs` : "—"}
                              </p>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}

                  <PaginationBar
                    page={paged.page}
                    totalPages={paged.totalPages}
                    totalItems={paged.totalItems}
                    startIndex={paged.startIndex}
                    endIndex={paged.endIndex}
                    pageSize={pageSize}
                    pageSizeOptions={[8, 16, 32]}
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
