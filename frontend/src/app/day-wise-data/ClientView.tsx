"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Download,
  ExternalLink,
  Eye,
  Flame,
  ThumbsUp,
  TrendingUp,
  Wand2,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { GraphRangeButtons } from "@/components/GraphRangeButtons";
import { MetricSummaryGrid } from "@/components/MetricSummaryGrid";
import { PaginationBar } from "@/components/PaginationBar";
import { PlatformConnectPrompt } from "@/components/PlatformConnectPrompt";
import { PlatformTabs } from "@/components/PlatformTabs";
import { groupItemsWeekly } from "@/lib/graphSeries";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingState } from "@/components/LoadingState";
import { TimezoneSelect } from "@/components/TimezoneSelect";
import {
  buildDayWiseCsv,
  buildDayWiseReport,
  sortDayWiseEntries,
  type DayFormatScope,
  type DaySortKey,
} from "@/lib/dayWiseMetrics";
import {
  filterDayEntriesByDateRange,
  getGraphDateRangeLabel,
  type GraphDateRange,
} from "@/lib/graphDateRange";
import { buildInstagramChannelSnapshot, cleanInstagramHandle } from "@/lib/instagramAnalytics";
import { paginateItems } from "@/lib/pagination";
import { formatCompactCount, getPlatformUiMeta, type CreatorPlatform } from "@/lib/platformConfig";
import { safeHttpUrl } from "@/lib/safeUrl";
import { useAppSelector } from "@/store/hooks";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

export default function DayWiseDataPage() {
  const {
    user,
    channel,
    snapshot,
    instagramOverview,
    aiStatus,
    loading,
    error: workspaceError,
  } = useStudioWorkspace();
  const selectedTz = useAppSelector((s) => s.ui.preferredTimeZone);

  const [platform, setPlatform] = useState<CreatorPlatform>("youtube");
  const [formatScope, setFormatScope] = useState<DayFormatScope>("all");
  const [includeZeroDays, setIncludeZeroDays] = useState(false);
  const [sortBy, setSortBy] = useState<DaySortKey>("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(7);
  const [chartRange, setChartRange] = useState<GraphDateRange>("all");
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);
  const error = workspaceError;

  const igSnapshot = useMemo(
    () =>
      instagramOverview?.connected
        ? buildInstagramChannelSnapshot(instagramOverview)
        : null,
    [instagramOverview]
  );
  const igHandle = cleanInstagramHandle(instagramOverview?.username);
  const isIg = platform === "instagram";
  const meta = getPlatformUiMeta(platform);

  const videos = useMemo(
    () => (isIg ? igSnapshot?.videos ?? [] : snapshot?.videos ?? []),
    [isIg, igSnapshot, snapshot]
  );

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
  }, [platform, formatScope, includeZeroDays, sortBy, selectedTz, videos.length]);

  const paged = useMemo(
    () => paginateItems(sortedDays, page, pageSize),
    [sortedDays, page, pageSize]
  );

  // Chronological timeline filtered by selected 7 Days / 28 Days / All range
  const chartDays = useMemo(() => {
    const chrono = [...report.days].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    const filtered = filterDayEntriesByDateRange(chrono, chartRange);
    if (chartRange !== "all") {
      return filtered;
    }
    return groupItemsWeekly(
      filtered,
      (d) => d.dateKey,
      (weekItems, weekLabel, weekKey) => ({
        ...weekItems[0],
        dateKey: weekKey,
        dateLabel: `Wk ${weekLabel}`,
        totalViews: weekItems.reduce((s, x) => s + x.totalViews, 0),
        longViews: weekItems.reduce((s, x) => s + x.longViews, 0),
        shortViews: weekItems.reduce((s, x) => s + x.shortViews, 0),
        totalComments: weekItems.reduce((s, x) => s + x.totalComments, 0),
        longCount: weekItems.reduce((s, x) => s + x.longCount, 0),
        shortCount: weekItems.reduce((s, x) => s + x.shortCount, 0),
      })
    );
  }, [report.days, chartRange]);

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
    return <StudioLoadingState />;
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Day-Wise Calendar"
      pageSubtitle={
        isIg
          ? igHandle
            ? `Instagram @${igHandle} • Daily Posting Log (${report.summary.timeZone})`
            : `Instagram Daily Calendar (${report.summary.timeZone})`
          : channel
          ? `${snapshot?.channelTitle || channel.title} • Calendar Date Performance (${report.summary.timeZone})`
          : "Calendar Day Analytics"
      }
      headerActions={<TimezoneSelect />}
    >
      <main className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 py-4 sm:py-6 space-y-6">
        <PlatformTabs
          platform={platform}
          onChange={setPlatform}
          youtubeBadge={channel ? `${snapshot?.videoCount ?? 0} videos` : null}
          instagramBadge={
            instagramOverview?.connected ? (igHandle ? `@${igHandle}` : "Connected") : null
          }
          youtubePanel={
            !channel ? (
              <PlatformConnectPrompt
                platform="youtube"
                featureName="day-by-day upload consistency, daily views, and CSV calendar exports"
              />
            ) : (
              renderDayWiseContent(false)
            )
          }
          instagramPanel={
            !instagramOverview?.connected || !igSnapshot ? (
              <PlatformConnectPrompt
                platform="instagram"
                featureName="day-by-day Instagram Reels and Feed cadence plus daily play totals"
              />
            ) : (
              renderDayWiseContent(true)
            )
          }
        />
      </main>
    </StudioShell>
  );

  function renderDayWiseContent(instagramMode: boolean) {
    return (
          <>
            {error && (
              <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
                {error}
              </div>
            )}

            <MetricSummaryGrid
              columns={4}
              items={[
                {
                  label: "Active Posting Days",
                  value: String(report.summary.activeUploadDays),
                  sub: `Across ${report.summary.totalDaysSpan} day span`,
                  icon: <Calendar className="h-3.5 w-3.5 text-studio-accent" />,
                },
                {
                  label: `Avg ${meta.metricTitle} / Day`,
                  value: report.summary.avgViewsPerActiveDay.toLocaleString(),
                  sub: `${report.summary.avgUploadsPerActiveDay} posts / active day`,
                  icon: <Eye className="h-3.5 w-3.5 text-studio-pulse" />,
                },
                {
                  label: "Best Single Day",
                  value: report.summary.bestDay ? report.summary.bestDay.shortDateLabel : "—",
                  sub: report.summary.bestDay
                    ? `${report.summary.bestDay.totalViews.toLocaleString()} ${meta.metricWord} (${report.summary.bestDay.longCount}L / ${report.summary.bestDay.shortCount}S)`
                    : "No data",
                  icon: <Flame className="h-3.5 w-3.5 text-studio-emerald" />,
                },
                {
                  label: "Multi-Post Days",
                  value: String(report.summary.multiUploadDays),
                  sub: report.summary.highestEngagementDay
                    ? `Peak eng: ${report.summary.highestEngagementDay.shortDateLabel} (${report.summary.highestEngagementDay.engagementPct}%)`
                    : "Days with 2+ uploads",
                  icon: <TrendingUp className="h-3.5 w-3.5 text-studio-amber" />,
                },
              ]}
            />

            {/* Daily Views Timeline Chart (Stacked Long vs Shorts per Date) */}
            {report.days.length > 0 && (
              <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-studio-ink">
                      Day-by-Day Views Breakdown ({getGraphDateRangeLabel(chartRange)} &bull; {chartDays.length} Days Shown)
                    </h2>
                    <p className="text-[11px] text-studio-muted">
                      Hover or tap any day bar to inspect exact Long-Form vs. Shorts performance on that date
                    </p>
                  </div>
                  <GraphRangeButtons
                    value={chartRange}
                    onChange={(next) => {
                      setChartRange(next);
                      setHoveredDateKey(null);
                    }}
                  />
                </div>
                {chartDays.length > 0 && (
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
                      Overall Avg: {formatCompactCount(Math.round(chartDayAverages.overallAvg))}
                    </span>
                    {chartDayAverages.hasLong && (
                      <span className="inline-flex items-center gap-1 font-mono text-studio-accent">
                        <span className="w-3 border-t-2 border-dashed border-studio-accent" />
                        {meta.longSingular} Avg: {formatCompactCount(Math.round(chartDayAverages.longAvg))}
                      </span>
                    )}
                    {chartDayAverages.hasShort && (
                      <span className="inline-flex items-center gap-1 font-mono text-studio-rose">
                        <span className="w-3 border-t-2 border-dotted border-studio-rose" />
                        {meta.shortSingular} Avg: {formatCompactCount(Math.round(chartDayAverages.shortAvg))}
                      </span>
                    )}
                  </div>
                )}

                {chartDays.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg/60 p-8 text-center text-xs text-studio-muted">
                    No upload days recorded in {getGraphDateRangeLabel(chartRange)}. Switch to 28 Days or All to view earlier dates.
                  </div>
                ) : (
                <div className="relative h-44 sm:h-52 w-full pt-2 overflow-hidden">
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
                            {formatCompactCount(Math.round(maxChartDayViews * pct))}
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
                      const slotW = 542 / chartDays.length;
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
                          {(chartDays.length <= 12 || idx % 2 === 0) && (
                            <text
                              x={x + barW / 2}
                              y={173}
                              textAnchor="middle"
                              fill="rgb(var(--studio-muted))"
                              fontSize="8.5"
                              fontFamily="monospace"
                            >
                              {day.dateKey.slice(5)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
                )}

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
              </section>
            )}

            {/* Filter, Format Scope & Export Bar */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 flex flex-wrap items-center justify-between gap-3">
              <SegmentedTabs
                label="Day-wise format filter"
                value={formatScope}
                onChange={setFormatScope}
                fullWidthOnMobile
                items={[
                  { id: "all", label: "All Posts", tone: instagramMode ? "fuchsia" : "accent" },
                  { id: "short", label: meta.shortFormatLabel, tone: instagramMode ? "fuchsia" : "amber" },
                  { id: "long", label: meta.longFormatLabel, tone: "accent" },
                ]}
              />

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
                                  {v.shortVideo ? meta.shortBadge : meta.longBadge}
                                </span>
                                {instagramMode ? (
                                  <a
                                    href={safeHttpUrl(v.url) ?? "#"}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="truncate font-semibold text-studio-ink hover:text-fuchsia-300"
                                  >
                                    {v.title}
                                  </a>
                                ) : (
                                  <Link
                                    href={`/videos/${v.videoId}`}
                                    className="truncate font-semibold text-studio-ink hover:text-studio-accent"
                                  >
                                    {v.title}
                                  </Link>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-3 shrink-0 font-mono text-[11px] text-studio-muted">
                                <span className="text-studio-ink">
                                  {v.views.toLocaleString()} {meta.metricWord}
                                </span>
                                <span>{v.ratingCount.toLocaleString()} {meta.engagementWord}</span>
                                {safeHttpUrl(v.url) && (
                                  <a
                                    href={safeHttpUrl(v.url)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-studio-muted hover:text-studio-ink"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                    {instagramMode ? "Open" : "Watch"}
                                  </a>
                                )}
                                {!instagramMode && (
                                  <Link
                                    href={`/videos/${v.videoId}`}
                                    className="inline-flex items-center gap-1 font-sans font-semibold text-studio-accent hover:underline"
                                  >
                                    <Wand2 className="h-3 w-3" />
                                    Optimize
                                  </Link>
                                )}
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
    );
  }
}
