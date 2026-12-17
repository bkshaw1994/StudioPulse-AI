"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Download,
  ExternalLink,
  Eye,
  Flame,
  Globe,
  Loader2,
  RefreshCw,
  ThumbsUp,
  TrendingUp,
  Tv,
  Wand2,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { GraphDateRangeToggle } from "@/components/GraphDateRangeToggle";
import { PaginationBar } from "@/components/PaginationBar";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingSkeleton } from "@/components/StudioLoadingSkeleton";
import {
  buildDayWiseCsv,
  buildDayWiseReport,
  groupDayWiseEntriesByMonth,
  groupDayWiseEntriesByYear,
  sortDayWiseEntries,
  type DayFormatScope,
  type DaySortKey,
} from "@/lib/dayWiseMetrics";
import {
  describeGraphDateRange,
  filterVideosByDateRange,
  formatGraphDateRange,
  type GraphDateRange,
} from "@/lib/graphDateRange";
import { paginateItems } from "@/lib/pagination";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setPreferredTimeZone } from "@/store/uiSlice";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

const COMMON_TIMEZONES = [
  { value: "", label: "Browser Local Timezone" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" },
  { value: "America/New_York", label: "America/New_York (ET)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PT)" },
  { value: "Europe/London", label: "Europe/London (UK)" },
  { value: "UTC", label: "UTC" },
];

export default function DayWiseDataPage() {
  const dispatch = useAppDispatch();
  const {
    user,
    channel,
    snapshot,
    aiStatus,
    loading,
    loadingSnapshot: refreshing,
    error: workspaceError,
    forceRefreshSnapshot,
  } = useStudioWorkspace();
  const selectedTz = useAppSelector((s) => s.ui.preferredTimeZone);

  const [formatScope, setFormatScope] = useState<DayFormatScope>("all");
  const [includeZeroDays, setIncludeZeroDays] = useState(false);
  const [sortBy, setSortBy] = useState<DaySortKey>("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(7);
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);
  const [graphDateRange, setGraphDateRange] = useState<GraphDateRange>(28);
  const [localError, setLocalError] = useState<string | null>(null);
  const error = localError ?? workspaceError;

  const handleTzChange = (tz: string) => {
    dispatch(setPreferredTimeZone(tz));
    try {
      window.localStorage.setItem("studiopulse_timezone", tz);
    } catch {
      // ignore
    }
  };

  const handleRefresh = async () => {
    setLocalError(null);
    try {
      await forceRefreshSnapshot();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to refresh channel catalog");
    }
  };

  const videos = useMemo(() => snapshot?.videos ?? [], [snapshot]);

  const report = useMemo(
    () =>
      buildDayWiseReport(videos, {
        timeZone: selectedTz || undefined,
        formatScope,
        includeZeroDays,
      }),
    [videos, selectedTz, formatScope, includeZeroDays]
  );

  const sortedDays = useMemo(
    () => sortDayWiseEntries(report.days, sortBy),
    [report.days, sortBy]
  );

  useEffect(() => {
    setPage(1);
  }, [formatScope, includeZeroDays, sortBy, selectedTz, videos.length]);

  const paged = useMemo(
    () => paginateItems(sortedDays, page, pageSize),
    [sortedDays, page, pageSize]
  );

  const chartVideos = useMemo(
    () => filterVideosByDateRange(videos, graphDateRange),
    [videos, graphDateRange]
  );
  const chartReport = useMemo(
    () =>
      buildDayWiseReport(chartVideos, {
        timeZone: selectedTz || undefined,
        formatScope,
        includeZeroDays: graphDateRange !== "all",
        maxCalendarSpanDays: graphDateRange === 7 ? 7 : 28,
      }),
    [chartVideos, selectedTz, formatScope, graphDateRange]
  );

  // Upload dates are plotted with each video's lifetime views.
  const chartDays = useMemo(() => {
    const chronological = [...chartReport.days].sort((a, b) =>
      a.dateKey.localeCompare(b.dateKey)
    );
    if (graphDateRange !== "all") return chronological;
    const monthly = groupDayWiseEntriesByMonth(chronological);
    return monthly.length > 24
      ? groupDayWiseEntriesByYear(chronological)
      : monthly;
  }, [chartReport.days, graphDateRange]);
  const chartTimeUnit =
    graphDateRange === "all" && chartDays[0]?.weekday === "Year" ? "year" : "month";
  const timelinePlotWidth = 548;

  const maxChartDayViews = useMemo(
    () => Math.max(1, ...chartDays.map((d) => d.totalViews)),
    [chartDays]
  );

  const chartDayAverages = useMemo(() => {
    if (chartDays.length === 0) {
      return { overallAvg: 0, longAvg: 0, shortAvg: 0, hasLong: false, hasShort: false };
    }
    const overallAvg = chartDays.reduce((s, d) => s + d.totalViews, 0) / chartDays.length;
    const longDays = chartDays.filter((d) => d.longCount > 0);
    const shortDays = chartDays.filter((d) => d.shortCount > 0);
    const longAvg = longDays.length > 0 ? longDays.reduce((s, d) => s + d.longViews, 0) / longDays.length : 0;
    const shortAvg = shortDays.length > 0 ? shortDays.reduce((s, d) => s + d.shortViews, 0) / shortDays.length : 0;
    return {
      overallAvg,
      longAvg,
      shortAvg,
      hasLong: longDays.length > 0,
      hasShort: shortDays.length > 0,
    };
  }, [chartDays]);

  const hoveredDay = useMemo(
    () => chartDays.find((d) => d.dateKey === hoveredDateKey) ?? null,
    [chartDays, hoveredDateKey]
  );

  const csvExport = useMemo(() => buildDayWiseCsv(sortedDays), [sortedDays]);

  const summaryText = useMemo(() => {
    const lines = sortedDays.slice(0, 10).map(
      (d) =>
        `${d.displayDate}: ${d.totalUploads} upload(s) (${d.longCount}L / ${d.shortCount}S) — ${d.totalViews.toLocaleString()} views (${d.engagementPct}% eng)`
    );
    return [`Day-Wise Upload Log (${report.summary.timeZone})`, ...lines].join("\n");
  }, [sortedDays, report.summary.timeZone]);

  const handleDownloadCsv = () => {
    const blob = new Blob([csvExport], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "studiopulse-day-wise-data.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return <StudioLoadingSkeleton />;
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Day-Wise Data"
      pageSubtitle={
        channel
          ? `${snapshot?.channelTitle || channel.title} • Calendar Date Performance (${report.summary.timeZone})`
          : "Calendar Day Analytics"
      }
      headerActions={
        <>
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1 text-xs">
            <Globe className="h-3.5 w-3.5 text-studio-pulse shrink-0" />
            <select
              aria-label="Day-wise timezone"
              value={selectedTz}
              onChange={(e) => handleTzChange(e.target.value)}
              className="bg-transparent text-xs text-studio-ink focus:outline-none"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.label} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>

          {channel && (
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefresh}
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-elevated px-3 py-1.5 text-xs font-semibold text-studio-ink hover:border-studio-accent disabled:opacity-50"
            >
              {refreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sync Days
            </button>
          )}
        </>
      }
    >
      <main className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 py-4 sm:py-6 space-y-6">
        {!channel ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface p-10 text-center space-y-3">
            <Tv className="h-8 w-8 text-studio-accent mx-auto" />
            <h2 className="text-base font-bold text-studio-ink">Connect Your Channel First</h2>
            <p className="text-xs text-studio-muted">
              Connect your YouTube channel on Studio Home to inspect day-by-day upload history, daily views, and Long vs. Shorts output.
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
            {error && (
              <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
                {error}
              </div>
            )}

            {/* Day-Wise KPI Strip */}
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
              <DayKpiCard
                label="Active Upload Days"
                value={String(report.summary.activeUploadDays)}
                sub={`Across ${report.summary.totalDaysSpan} day span`}
                icon={<Calendar className="h-3.5 w-3.5 text-studio-accent" />}
              />
              <DayKpiCard
                label="Avg Views / Upload Day"
                value={report.summary.avgViewsPerActiveDay.toLocaleString()}
                sub={`${report.summary.avgUploadsPerActiveDay} uploads / active day`}
                icon={<Eye className="h-3.5 w-3.5 text-studio-pulse" />}
              />
              <DayKpiCard
                label="Best Single Day"
                value={report.summary.bestDay ? report.summary.bestDay.shortDateLabel : "—"}
                sub={
                  report.summary.bestDay
                    ? `${report.summary.bestDay.totalViews.toLocaleString()} views (${report.summary.bestDay.longCount}L / ${report.summary.bestDay.shortCount}S)`
                    : "No data"
                }
                icon={<Flame className="h-3.5 w-3.5 text-studio-emerald" />}
              />
              <DayKpiCard
                label="Multi-Upload Days"
                value={String(report.summary.multiUploadDays)}
                sub={
                  report.summary.highestEngagementDay
                    ? `Peak eng: ${report.summary.highestEngagementDay.shortDateLabel} (${report.summary.highestEngagementDay.engagementPct}%)`
                    : "Days with 2+ uploads"
                }
                icon={<TrendingUp className="h-3.5 w-3.5 text-studio-amber" />}
              />
            </div>

            {/* Daily Views Timeline Chart (Stacked Long vs Shorts per Date) */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-studio-ink">
                      {graphDateRange === "all"
                        ? `Upload Views by ${chartTimeUnit} (${formatGraphDateRange(graphDateRange)})`
                        : `Upload Views by Day (${formatGraphDateRange(graphDateRange)})`}
                    </h2>
                    <p className="text-[11px] text-studio-muted">
                      {graphDateRange === "all"
                        ? `${chartTimeUnit === "year" ? "Annual" : "Monthly"} lifetime views from all uploads. Hover or tap a bar for details.`
                        : "Lifetime views from uploads published in this period. Hover or tap a bar for details."}
                    </p>
                  </div>
                  <GraphDateRangeToggle value={graphDateRange} onChange={setGraphDateRange} />
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-studio-ink">
                      <span className="h-2.5 w-2.5 rounded-sm bg-studio-accent" />
                      Long Views
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-studio-ink">
                      <span className="h-2.5 w-2.5 rounded-sm bg-studio-rose" />
                      Shorts Views
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-studio-amber">
                      <span className="w-3 border-t-2 border-dashed border-studio-amber" />
                      {graphDateRange === "all"
                        ? `${chartTimeUnit === "year" ? "Annual" : "Monthly"} Avg`
                        : "Overall Avg"}:{" "}
                      {formatCompact(Math.round(chartDayAverages.overallAvg))}
                    </span>
                    {chartDayAverages.hasLong && (
                      <span className="inline-flex items-center gap-1 font-mono text-studio-accent">
                        <span className="w-3 border-t-2 border-dashed border-studio-accent" />
                        Long Avg: {formatCompact(Math.round(chartDayAverages.longAvg))}
                      </span>
                    )}
                    {chartDayAverages.hasShort && (
                      <span className="inline-flex items-center gap-1 font-mono text-studio-rose">
                        <span className="w-3 border-t-2 border-dotted border-studio-rose" />
                        Short Avg: {formatCompact(Math.round(chartDayAverages.shortAvg))}
                      </span>
                    )}
                  </div>
                </div>

                <div className="relative h-44 sm:h-52 w-full pt-2">
                  <svg viewBox="0 0 600 185" className="h-full w-full">
                    {[0.25, 0.5, 0.75, 1].map((pct) => {
                      const y = 155 - pct * 135;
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
                            fontSize="9"
                            fontFamily="monospace"
                          >
                            {formatCompact(Math.round(maxChartDayViews * pct))}
                          </text>
                        </g>
                      );
                    })}

                    {/* Average benchmark lines: Overall, Long Avg, Short Avg */}
                    {[
                      {
                        key: "day-overall",
                        value: chartDayAverages.overallAvg,
                        color: "rgb(var(--studio-amber))",
                        dash: "5 4",
                        show: chartDays.length > 0,
                      },
                      {
                        key: "day-long",
                        value: chartDayAverages.longAvg,
                        color: "rgb(var(--studio-accent))",
                        dash: "7 3",
                        show: chartDayAverages.hasLong,
                      },
                      {
                        key: "day-short",
                        value: chartDayAverages.shortAvg,
                        color: "rgb(var(--studio-rose))",
                        dash: "2 3",
                        show: chartDayAverages.hasShort,
                      },
                    ]
                      .filter((ref) => ref.show)
                      .map((ref) => {
                        const y = Math.max(16, Math.min(153, 155 - (ref.value / maxChartDayViews) * 135));
                        return (
                          <line
                            key={ref.key}
                            x1={42}
                            y1={y}
                            x2={590}
                            y2={y}
                            stroke={ref.color}
                            strokeDasharray={ref.dash}
                            strokeWidth={1.6}
                          />
                        );
                      })}

                    {chartDays.map((day, idx) => {
                      const slotW = timelinePlotWidth / chartDays.length;
                      const barW = Math.max(8, Math.min(26, slotW * 0.65));
                      const x = 44 + idx * slotW + (slotW - barW) / 2;

                      const totalH = day.totalViews > 0 ? Math.max(4, (day.totalViews / maxChartDayViews) * 135) : 0;
                      const shortRatio = day.totalViews > 0 ? day.shortViews / day.totalViews : 0;
                      const shortH = totalH * shortRatio;
                      const longH = totalH - shortH;
                      const longY = 155 - totalH;
                      const shortY = 155 - shortH;
                      const active = hoveredDateKey === day.dateKey;

                      return (
                        <g
                          key={day.dateKey}
                          onMouseEnter={() => setHoveredDateKey(day.dateKey)}
                          onMouseLeave={() => setHoveredDateKey(null)}
                          onClick={() => setHoveredDateKey(day.dateKey)}
                          className="cursor-pointer"
                        >
                          {day.totalViews === 0 ? (
                            <rect
                              x={x}
                              y={152}
                              width={barW}
                              height={3}
                              rx={1}
                              fill="rgb(var(--studio-border))"
                            />
                          ) : (
                            <>
                              {longH > 0 && (
                                <rect
                                  x={x}
                                  y={longY}
                                  width={barW}
                                  height={longH}
                                  rx={shortH > 0 ? 0 : 3}
                                  fill="rgb(var(--studio-accent))"
                                  opacity={hoveredDateKey === null || active ? 0.92 : 0.45}
                                />
                              )}
                              {shortH > 0 && (
                                <rect
                                  x={x}
                                  y={shortY}
                                  width={barW}
                                  height={shortH}
                                  rx={longH > 0 ? 0 : 3}
                                  fill="rgb(var(--studio-rose))"
                                  opacity={hoveredDateKey === null || active ? 0.92 : 0.45}
                                />
                              )}
                            </>
                          )}
                          {(chartDays.length <= 24 || idx % 2 === 0) && (
                            <text
                              x={x + barW / 2}
                              y={173}
                              textAnchor="middle"
                              fill="rgb(var(--studio-muted))"
                              fontSize="8.5"
                              fontFamily="monospace"
                            >
                              {graphDateRange === "all"
                                ? day.shortDateLabel
                                : day.dateKey.slice(5)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {hoveredDay && (
                  <div className="rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-studio-ink">{hoveredDay.displayDate}</span>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                      <span>{hoveredDay.totalUploads} upload(s)</span>
                      <span className="text-studio-accent">
                        Long: {hoveredDay.longViews.toLocaleString()}
                      </span>
                      <span className="text-studio-rose">
                        Shorts: {hoveredDay.shortViews.toLocaleString()}
                      </span>
                      <span className="text-studio-emerald font-bold">
                        Total: {hoveredDay.totalViews.toLocaleString()}
                      </span>
                    </div>
                  </div>
                )}
                {chartDays.length === 0 && (
                  <p className="text-center text-xs text-studio-muted">
                    No uploads published for {describeGraphDateRange(graphDateRange)}.
                  </p>
                )}
              </section>

            {/* Filter, Format Scope & Export Bar */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap sm:inline-flex w-full sm:w-auto rounded-xl border border-studio-border bg-studio-bg p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setFormatScope("all")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    formatScope === "all"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  All Content
                </button>
                <button
                  type="button"
                  onClick={() => setFormatScope("long")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    formatScope === "long"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  Long Videos
                </button>
                <button
                  type="button"
                  onClick={() => setFormatScope("short")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    formatScope === "short"
                      ? "bg-studio-rose text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  Short Videos
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs text-studio-ink">
                  <input
                    type="checkbox"
                    checked={includeZeroDays}
                    onChange={(e) => setIncludeZeroDays(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span>Include rest days (0 uploads)</span>
                </label>

                <select
                  aria-label="Sort days"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as DaySortKey)}
                  className="rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-ink focus:outline-none"
                >
                  <option value="newest">Newest Day First</option>
                  <option value="oldest">Oldest Day First</option>
                  <option value="most_views">Most Views Day</option>
                  <option value="highest_engagement">Highest Engagement %</option>
                  <option value="most_uploads">Most Uploads</option>
                </select>

                <CopyButton text={summaryText} label="Copy Summary" />

                <button
                  type="button"
                  disabled={sortedDays.length === 0}
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-elevated px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-emerald disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5 text-studio-emerald" />
                  Export CSV
                </button>
              </div>
            </div>

            {/* Day-by-Day Paginated Records */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-studio-ink">
                    Day-Wise Breakdown ({sortedDays.length} {sortedDays.length === 1 ? "day" : "days"})
                  </h2>
                  <p className="text-xs text-studio-muted">
                    Exact calendar-date metrics grouped in {report.summary.timeZone}
                  </p>
                </div>
              </div>

              {paged.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg p-6 text-center text-xs text-studio-muted">
                  No dated uploads matched the current filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {paged.items.map((day) => (
                    <div
                      key={day.dateKey}
                      className={`rounded-xl border p-4 space-y-3 ${
                        day.totalUploads === 0
                          ? "border-dashed border-studio-border bg-studio-bg/50"
                          : "border-studio-border bg-studio-bg"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-studio-ink">
                            {day.displayDate}
                          </span>
                          {day.totalUploads === 0 ? (
                            <span className="rounded-full border border-studio-border bg-studio-surface px-2 py-0.5 text-[10px] font-medium text-studio-muted">
                              Rest Day &bull; 0 uploads
                            </span>
                          ) : (
                            <>
                              {day.longCount > 0 && (
                                <span className="rounded-full bg-studio-accent/15 border border-studio-accent/35 px-2 py-0.5 text-[10px] font-bold text-studio-accent">
                                  {day.longCount} Long
                                </span>
                              )}
                              {day.shortCount > 0 && (
                                <span className="rounded-full bg-studio-rose/15 border border-studio-rose/35 px-2 py-0.5 text-[10px] font-bold text-studio-rose">
                                  {day.shortCount} Short{day.shortCount > 1 ? "s" : ""}
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        {day.totalUploads > 0 && (
                          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                            <span className="inline-flex items-center gap-1 font-bold text-studio-ink">
                              <Eye className="h-3.5 w-3.5 text-studio-pulse" />
                              {day.totalViews.toLocaleString()} views
                            </span>
                            <span className="inline-flex items-center gap-1 text-studio-emerald">
                              <ThumbsUp className="h-3 w-3" />
                              {day.totalRatings.toLocaleString()} ({day.engagementPct}%)
                            </span>
                            {day.totalWatchTimeMinutes > 0 && (
                              <span className="text-studio-muted">
                                {Math.round(day.totalWatchTimeMinutes).toLocaleString()}m watch
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {day.videos.length > 0 && (
                        <div className="space-y-2 border-t border-studio-border/60 pt-2.5">
                          {day.videos.map((v) => (
                            <div
                              key={v.videoId}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-studio-border/70 bg-studio-surface px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                    v.shortVideo
                                      ? "bg-studio-rose/15 text-studio-rose"
                                      : "bg-studio-accent/15 text-studio-accent"
                                  }`}
                                >
                                  {v.shortVideo ? "SHORT" : "LONG"}
                                </span>
                                <Link
                                  href={`/videos/${v.videoId}`}
                                  className="truncate font-semibold text-studio-ink hover:text-studio-accent"
                                >
                                  {v.title}
                                </Link>
                              </div>

                              <div className="flex flex-wrap items-center gap-3 shrink-0 font-mono text-[11px] text-studio-muted">
                                <span className="text-studio-ink">{v.views.toLocaleString()} views</span>
                                <span>{v.ratingCount.toLocaleString()} likes</span>
                                <a
                                  href={v.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-studio-muted hover:text-studio-ink"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  Watch
                                </a>
                                <Link
                                  href={`/videos/${v.videoId}`}
                                  className="inline-flex items-center gap-1 font-sans font-semibold text-studio-accent hover:underline"
                                >
                                  <Wand2 className="h-3 w-3" />
                                  Optimize
                                </Link>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}

                  <PaginationBar
                    page={paged.page}
                    totalPages={paged.totalPages}
                    totalItems={paged.totalItems}
                    startIndex={paged.startIndex}
                    endIndex={paged.endIndex}
                    pageSize={paged.pageSize}
                    pageSizeOptions={[7, 14, 30]}
                    onPageChange={setPage}
                    onPageSizeChange={(next) => {
                      setPageSize(next);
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

function DayKpiCard({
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
      <p className="mt-0.5 text-[10px] text-studio-muted truncate">{sub}</p>
    </div>
  );
}

function formatCompact(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}
