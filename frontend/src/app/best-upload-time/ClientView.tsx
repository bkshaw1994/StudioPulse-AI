"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  Film,
  Flame,
  Globe,
  Loader2,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Tv,
  Zap,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { GraphDateRangeToggle } from "@/components/GraphDateRangeToggle";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingSkeleton } from "@/components/StudioLoadingSkeleton";
import {
  analyzeUploadSchedule,
  TIME_WINDOWS,
  WEEKDAY_ORDER,
  type FormatScheduleRecommendation,
} from "@/lib/uploadSchedule";
import {
  describeGraphDateRange,
  filterVideosByDateRange,
  type GraphDateRange,
} from "@/lib/graphDateRange";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { setPreferredTimeZone } from "@/store/uiSlice";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

type ScopeTab = "long" | "short" | "all";

const COMPACT_TIME_WINDOW_LABELS: Record<string, string> = {
  early_morning: "Early AM",
  late_morning: "Late AM",
  afternoon: "Afternoon",
  evening_prime: "Evening",
  night: "Night",
  late_night: "Late Night",
};

const COMMON_TIMEZONES = [
  { value: "", label: "Browser Local Timezone" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" },
  { value: "America/New_York", label: "America/New_York (ET)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PT)" },
  { value: "Europe/London", label: "Europe/London (UK)" },
  { value: "UTC", label: "UTC" },
];

export default function BestUploadTimePage() {
  const _router = useRouter();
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

  const [scopeTab, setScopeTab] = useState<ScopeTab>("long");
  const [graphDateRange, setGraphDateRange] = useState<GraphDateRange>(28);
  const [localError, setLocalError] = useState<string | null>(null);
  const error = localError ?? workspaceError;

  useEffect(() => {
    void _router;
  }, [_router]);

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
      setLocalError(err instanceof Error ? err.message : "Failed to refresh channel timestamps");
    }
  };

  const videos = useMemo(() => snapshot?.videos ?? [], [snapshot]);
  const chartVideos = useMemo(
    () => filterVideosByDateRange(videos, graphDateRange),
    [videos, graphDateRange]
  );
  const schedule = useMemo(
    () => analyzeUploadSchedule(chartVideos, { timeZone: selectedTz || undefined }),
    [chartVideos, selectedTz]
  );

  const activeReport: FormatScheduleRecommendation = useMemo(() => {
    if (scopeTab === "short") return schedule.shorts;
    if (scopeTab === "all") return schedule.overall;
    return schedule.longForm;
  }, [scopeTab, schedule]);

  const maxDayAvgViews = useMemo(
    () => Math.max(1, ...activeReport.dayStats.map((d) => d.avgViews)),
    [activeReport]
  );
  const maxWinAvgViews = useMemo(
    () => Math.max(1, ...activeReport.windowStats.map((w) => w.avgViews)),
    [activeReport]
  );
  const maxHeatViews = useMemo(
    () => Math.max(1, ...activeReport.heatmap.map((c) => c.avgViews)),
    [activeReport]
  );

  const copySummaryText = useMemo(() => {
    return [
      `StudioPulse Best Upload Schedule (${schedule.timeZone})`,
      `- Next Long-Form Upload: ${schedule.longForm.nextUploadDisplay} (${schedule.longForm.bestDayName} • ${schedule.longForm.bestWindowLabel})`,
      `  Upload Unlisted by: ${schedule.longForm.publishLeadHourFormatted} for HD/4K processing`,
      `- Next YouTube Short: ${schedule.shorts.nextUploadDisplay} (${schedule.shorts.bestDayName} • ${schedule.shorts.bestWindowLabel})`,
      `  Upload Unlisted by: ${schedule.shorts.publishLeadHourFormatted}`,
    ].join("\n");
  }, [schedule]);

  if (loading) {
    return <StudioLoadingSkeleton />;
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Best Day & Time to Upload"
      pageSubtitle={
        channel
          ? `${snapshot?.channelTitle || channel.title} • Next Upload Window Advisor (${schedule.timeZone})`
          : "Upload Timing Optimizer"
      }
      headerActions={
        <>
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1 text-xs">
            <Globe className="h-3.5 w-3.5 text-studio-pulse shrink-0" />
            <select
              aria-label="Schedule timezone"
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
              Sync Timestamps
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
              Connect your YouTube channel on Studio Home so we can analyze your past upload timestamps and recommend the highest-view day &amp; time for your next video.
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

            {/* Next Recommended Upload Slots: Long Video vs YouTube Short */}
            <div className="grid gap-5 md:grid-cols-2">
              <RecommendedSlotCard
                title="Next Long-Form Video Upload"
                badgeLabel="LONG VIDEO"
                accent="accent"
                rec={schedule.longForm}
                onSelectScope={() => setScopeTab("long")}
                isSelected={scopeTab === "long"}
              />
              <RecommendedSlotCard
                title="Next YouTube Short Upload"
                badgeLabel="SHORT (<60s)"
                accent="rose"
                rec={schedule.shorts}
                onSelectScope={() => setScopeTab("short")}
                isSelected={scopeTab === "short"}
              />
            </div>

            {/* Scope Selector + Copyable Plan Bar */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap sm:inline-flex w-full sm:w-auto rounded-xl border border-studio-border bg-studio-bg p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setScopeTab("long")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    scopeTab === "long"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  Long Videos ({schedule.longForm.sampleSize})
                </button>
                <button
                  type="button"
                  onClick={() => setScopeTab("short")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    scopeTab === "short"
                      ? "bg-studio-rose text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  Short Videos ({schedule.shorts.sampleSize})
                </button>
                <button
                  type="button"
                  onClick={() => setScopeTab("all")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    scopeTab === "all"
                      ? "bg-studio-pulse text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  Combined Catalog ({schedule.overall.sampleSize})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] text-studio-muted">
                  Graphs: {describeGraphDateRange(graphDateRange)} • Timezone: {schedule.timeZone}
                </span>
                <CopyButton text={copySummaryText} label="Copy Upload Plan" />
              </div>
            </div>

            {/* Rationale Banner */}
            <div className="rounded-2xl border border-studio-amber/35 bg-studio-surface p-4 flex items-start gap-3">
              <Sparkles className="h-4 w-4 text-studio-amber shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-studio-ink">
                  Why{" "}
                  <span className="text-studio-amber">
                    {activeReport.bestDayName} at {activeReport.bestTimeFormatted}
                  </span>{" "}
                  is suggested next
                </p>
                <p className="text-studio-muted leading-relaxed">{activeReport.rationale}</p>
              </div>
            </div>

            {/* Day of Week & Time Window Charts */}
            <div className="grid gap-5 lg:grid-cols-2">
              {/* Day-of-Week Breakdown */}
              <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-studio-ink inline-flex items-center gap-1.5">
                      <Calendar className="h-4 w-4 text-studio-accent" />
                      Best Day of Week ({scopeTab === "short" ? "Shorts" : scopeTab === "long" ? "Long Videos" : "All"})
                    </h2>
                    <p className="text-[11px] text-studio-muted">
                      Average views and upload volume per weekday in {schedule.timeZone}
                    </p>
                  </div>
                  <GraphDateRangeToggle value={graphDateRange} onChange={setGraphDateRange} />
                </div>

                <div className="space-y-2.5">
                  {activeReport.dayStats.map((day) => {
                    const pct = day.count > 0 ? Math.max(8, Math.round((day.avgViews / maxDayAvgViews) * 100)) : 0;
                    return (
                      <div key={day.dayIndex} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="w-9 font-mono font-bold text-studio-ink">
                              {day.shortName}
                            </span>
                            {day.isBest && (
                              <span className="rounded-full bg-studio-emerald/15 border border-studio-emerald/40 px-2 py-0.5 text-[10px] font-bold text-studio-emerald">
                                BEST DAY
                              </span>
                            )}
                            <span className="text-[11px] text-studio-muted">
                              ({day.count} {day.count === 1 ? "upload" : "uploads"})
                            </span>
                          </div>
                          <span className="font-mono text-studio-ink">
                            {day.count > 0 ? (
                              <>
                                {day.avgViews.toLocaleString()} avg{" "}
                                <span
                                  className={
                                    day.liftPct >= 0 ? "text-studio-emerald" : "text-studio-amber"
                                  }
                                >
                                  ({day.liftPct >= 0 ? `+${day.liftPct}%` : `${day.liftPct}%`})
                                </span>
                              </>
                            ) : (
                              <span className="text-studio-muted">No uploads</span>
                            )}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full border border-studio-border bg-studio-bg">
                          <div
                            className={`h-full rounded-full transition-all ${
                              day.isBest
                                ? "bg-studio-emerald"
                                : day.count > 0
                                ? "bg-studio-accent"
                                : "bg-transparent"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Time-of-Day Window Breakdown */}
              <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-studio-ink inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-studio-amber" />
                      Best Time-of-Day Window
                    </h2>
                    <p className="text-[11px] text-studio-muted">
                      When your viewers click and engage fastest after publishing
                    </p>
                  </div>
                  <GraphDateRangeToggle value={graphDateRange} onChange={setGraphDateRange} />
                </div>

                <div className="space-y-2.5">
                  {activeReport.windowStats.map((win) => {
                    const pct = win.count > 0 ? Math.max(8, Math.round((win.avgViews / maxWinAvgViews) * 100)) : 0;
                    return (
                      <div key={win.id} className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-studio-ink">{win.label}</span>
                            <span className="font-mono text-[11px] text-studio-muted">
                              ({win.shortRange})
                            </span>
                            {win.isBest && (
                              <span className="rounded-full bg-studio-amber/15 border border-studio-amber/40 px-2 py-0.5 text-[10px] font-bold text-studio-amber">
                                PEAK WINDOW
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-studio-ink">
                            {win.count > 0 ? (
                              <>
                                {win.avgViews.toLocaleString()} avg ({win.count})
                              </>
                            ) : (
                              <span className="text-studio-muted">Untested</span>
                            )}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full border border-studio-border bg-studio-bg">
                          <div
                            className={`h-full rounded-full transition-all ${
                              win.isBest
                                ? "bg-studio-amber"
                                : win.count > 0
                                ? "bg-studio-pulse"
                                : "bg-transparent"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Day x Time Heatmap Matrix */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-studio-ink inline-flex items-center gap-1.5">
                    <Flame className="h-4 w-4 text-studio-rose" />
                    Day &times; Time Performance Heatmap
                  </h2>
                  <p className="text-[11px] text-studio-muted">
                    Highlights which day and time combinations drove peak views (dashed highlight = suggested next slot)
                  </p>
                </div>
                <GraphDateRangeToggle value={graphDateRange} onChange={setGraphDateRange} />
              </div>

              <div className="pb-1">
                <table className="w-full table-fixed border-separate border-spacing-1 text-xs">
                  <thead>
                    <tr>
                      <th className="text-left font-mono text-[11px] text-studio-muted px-2 py-1">
                        Day
                      </th>
                      {TIME_WINDOWS.map((w) => (
                        <th
                          key={w.id}
                          className="text-center font-mono text-[8px] leading-tight text-studio-muted px-0.5 sm:px-2 py-1 sm:text-[10px]"
                        >
                          <div title={w.label}>
                            <span className="sm:hidden">{COMPACT_TIME_WINDOW_LABELS[w.id]}</span>
                            <span className="hidden sm:inline">{w.label}</span>
                          </div>
                          <div className="hidden font-normal opacity-80 sm:block">{w.shortRange}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {WEEKDAY_ORDER.map((day) => (
                      <tr key={day.dayIndex}>
                        <td className="font-mono font-bold text-studio-ink px-2 py-2">
                          {day.shortName}
                        </td>
                        {TIME_WINDOWS.map((win) => {
                          const cell = activeReport.heatmap.find(
                            (c) => c.dayIndex === day.dayIndex && c.windowId === win.id
                          );
                          const count = cell?.count ?? 0;
                          const avg = cell?.avgViews ?? 0;
                          const ratio = count > 0 ? avg / maxHeatViews : 0;
                          const isTarget =
                            day.dayIndex === activeReport.bestDayIndex &&
                            win.id === activeReport.bestWindowId;

                          const bgClass =
                            count === 0
                              ? "bg-studio-bg text-studio-muted/60"
                              : ratio >= 0.75
                              ? "bg-studio-emerald/25 text-studio-emerald font-bold"
                              : ratio >= 0.4
                              ? "bg-studio-accent/20 text-studio-accent font-semibold"
                              : "bg-studio-pulse/15 text-studio-pulse";

                          return (
                            <td
                              key={win.id}
                              title={`${avg.toLocaleString()} average views • ${count} upload(s)${cell?.topTitle ? ` • Top: ${cell.topTitle}` : ""}`}
                              className={`rounded-lg min-w-0 px-0.5 sm:px-2 py-2 text-center font-mono text-[9px] whitespace-nowrap sm:text-[11px] ${bgClass} ${
                                isTarget ? "ring-2 ring-studio-amber border border-studio-amber" : "border border-studio-border/60"
                              }`}
                            >
                              {count > 0 ? (
                                <div>
                                  <div>{avg.toLocaleString(undefined, { notation: "compact", maximumFractionDigits: 1 })}</div>
                                  <div className="text-[8px] opacity-80">{count}x</div>
                                </div>
                              ) : isTarget ? (
                                <span className="text-[10px] text-studio-amber font-bold">TRY NEXT</span>
                              ) : (
                                "—"
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Upload Execution Tips */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-3">
              <h2 className="text-sm font-semibold text-studio-ink inline-flex items-center gap-1.5">
                <Zap className="h-4 w-4 text-studio-emerald" />
                Release Timing Playbook (Maximize First-2-Hour Views)
              </h2>
              <div className="grid gap-3 md:grid-cols-3 text-xs">
                <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-1">
                  <p className="font-bold text-studio-ink">1. Upload Unlisted 2 Hours Early</p>
                  <p className="text-studio-muted leading-relaxed">
                    Upload as Unlisted by <strong>{activeReport.publishLeadHourFormatted}</strong> so HD/4K processing, captions, and ad-suitability checks complete before going Public at{" "}
                    <strong>{activeReport.bestTimeFormatted}</strong>.
                  </p>
                </div>
                <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-1">
                  <p className="font-bold text-studio-ink">2. Bridge Long-Form With Shorts</p>
                  <p className="text-studio-muted leading-relaxed">
                    Publish your Long Video on{" "}
                    <strong>{schedule.longForm.bestDayName}</strong> and drop a companion teaser Short on{" "}
                    <strong>{schedule.shorts.bestDayName} at {schedule.shorts.bestTimeFormatted}</strong> pointing to the full video.
                  </p>
                </div>
                <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-1">
                  <p className="font-bold text-studio-ink">3. Reply &amp; Pin Within 30 Minutes</p>
                  <p className="text-studio-muted leading-relaxed">
                    Early subscriber notifications create the first impression spike—reply to early comments and pin a curiosity question to boost early velocity.
                  </p>
                </div>
              </div>
            </section>
          </>
        )}
      </main>
    </StudioShell>
  );
}

function RecommendedSlotCard({
  title,
  badgeLabel,
  accent,
  rec,
  onSelectScope,
  isSelected,
}: {
  title: string;
  badgeLabel: string;
  accent: "accent" | "rose";
  rec: FormatScheduleRecommendation;
  onSelectScope: () => void;
  isSelected: boolean;
}) {
  const borderClass = isSelected
    ? accent === "rose"
      ? "border-studio-rose ring-1 ring-studio-rose/40"
      : "border-studio-accent ring-1 ring-studio-accent/40"
    : "border-studio-border";

  return (
    <div
      className={`rounded-2xl border ${borderClass} bg-studio-surface p-4 sm:p-5 space-y-3 transition`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Film
            className={`h-4 w-4 ${accent === "rose" ? "text-studio-rose" : "text-studio-accent"}`}
          />
          <h2 className="text-sm font-bold text-studio-ink">{title}</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
              accent === "rose"
                ? "bg-studio-rose/15 text-studio-rose border border-studio-rose/35"
                : "bg-studio-accent/15 text-studio-accent border border-studio-accent/35"
            }`}
          >
            {badgeLabel}
          </span>
          <span className="rounded-full border border-studio-border bg-studio-bg px-2 py-0.5 text-[10px] font-medium text-studio-muted">
            {rec.confidence === "data-backed"
              ? `${rec.sampleSize} uploads analyzed`
              : rec.confidence === "early-signal"
              ? `Early signal (${rec.sampleSize})`
              : "Prime benchmark"}
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            Suggested Next Upload
          </span>
          <span className="rounded-full bg-studio-emerald/15 px-2 py-0.5 font-mono text-[10px] font-bold text-studio-emerald">
            {rec.daysFromNowLabel}
          </span>
        </div>
        <p className="text-lg sm:text-xl font-extrabold text-studio-ink font-mono">
          {rec.nextUploadDisplay}
        </p>
        <p className="text-xs text-studio-muted">
          Best window: <strong className="text-studio-ink">{rec.bestWindowLabel}</strong> &bull;
          Upload Unlisted by{" "}
          <strong className="text-studio-amber">{rec.publishLeadHourFormatted}</strong>
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 font-mono">
          {rec.expectedLiftPct > 0 && (
            <span className="inline-flex items-center gap-1 text-studio-emerald font-semibold">
              <TrendingUp className="h-3.5 w-3.5" />
              +{rec.expectedLiftPct}% view lift in slot
            </span>
          )}
          {rec.avgCadenceDays > 0 && (
            <span className="text-studio-muted">Cadence: every {rec.avgCadenceDays}d</span>
          )}
        </div>
        <button
          type="button"
          onClick={onSelectScope}
          className="text-xs font-semibold text-studio-accent hover:underline"
        >
          {isSelected ? "Showing Breakdown Below" : "Inspect Breakdown ↓"}
        </button>
      </div>
    </div>
  );
}
