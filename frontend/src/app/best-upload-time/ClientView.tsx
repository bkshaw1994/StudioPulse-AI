"use client";

import { useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  Film,
  Flame,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { GraphRangeButtons } from "@/components/GraphRangeButtons";
import { PlatformConnectPrompt } from "@/components/PlatformConnectPrompt";
import { PlatformTabs } from "@/components/PlatformTabs";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingState } from "@/components/LoadingState";
import { TimezoneSelect } from "@/components/TimezoneSelect";
import {
  filterVideosByDateRange,
  getGraphDateRangeLabel,
  type GraphDateRange,
} from "@/lib/graphDateRange";
import { buildInstagramChannelSnapshot, cleanInstagramHandle } from "@/lib/instagramAnalytics";
import { getPlatformUiMeta, type CreatorPlatform } from "@/lib/platformConfig";
import {
  analyzeUploadSchedule,
  TIME_WINDOWS,
  WEEKDAY_ORDER,
  type FormatScheduleRecommendation,
} from "@/lib/uploadSchedule";
import { useAutoRefreshRequest } from "@/hooks/useAutoRefreshRequest";
import { useAppSelector } from "@/store/hooks";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

type ScopeTab = "long" | "short" | "all";

export default function BestUploadTimePage() {
  const {
    user,
    channel,
    snapshot,
    instagramOverview,
    aiStatus,
    loading,
    error: workspaceError,
    forceRefreshSnapshot,
    refreshInstagram,
  } = useStudioWorkspace();
  useAutoRefreshRequest(() => {
    void forceRefreshSnapshot?.();
    void refreshInstagram?.(true);
  });
  const selectedTz = useAppSelector((s) => s.ui.preferredTimeZone);

  const [platform, setPlatform] = useState<CreatorPlatform>("youtube");
  const [scopeTab, setScopeTab] = useState<ScopeTab>("short");
  const error = workspaceError;

  const igSnapshot = useMemo(
    () =>
      instagramOverview?.connected
        ? buildInstagramChannelSnapshot(instagramOverview)
        : null,
    [instagramOverview]
  );
  const igHandle = cleanInstagramHandle(instagramOverview?.username);

  const activeVideos = useMemo(
    () => (platform === "instagram" ? igSnapshot?.videos ?? [] : snapshot?.videos ?? []),
    [platform, igSnapshot, snapshot]
  );
  const [graphRange, setGraphRange] = useState<GraphDateRange>("all");
  const schedule = useMemo(
    () => analyzeUploadSchedule(activeVideos, { timeZone: selectedTz || undefined }),
    [activeVideos, selectedTz]
  );

  const graphVideos = useMemo(
    () => filterVideosByDateRange(activeVideos, graphRange),
    [activeVideos, graphRange]
  );
  const graphSchedule = useMemo(
    () =>
      graphRange === "all"
        ? schedule
        : analyzeUploadSchedule(graphVideos, { timeZone: selectedTz || undefined }),
    [graphRange, schedule, graphVideos, selectedTz]
  );

  const activeReport: FormatScheduleRecommendation = useMemo(() => {
    if (scopeTab === "short") return graphSchedule.shorts;
    if (scopeTab === "all") return graphSchedule.overall;
    return graphSchedule.longForm;
  }, [scopeTab, graphSchedule]);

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

  const meta = getPlatformUiMeta(platform);

  const copySummaryText = useMemo(() => {
    return [
      `StudioPulse ${meta.platformName} Posting Schedule (${schedule.timeZone})`,
      `- Next ${meta.longSingular}: ${schedule.longForm.nextUploadDisplay} (${schedule.longForm.bestDayName} • ${schedule.longForm.bestWindowLabel})`,
      `- Next ${meta.shortSingular}: ${schedule.shorts.nextUploadDisplay} (${schedule.shorts.bestDayName} • ${schedule.shorts.bestWindowLabel})`,
    ].join("\n");
  }, [meta, schedule]);

  if (loading) {
    return <StudioLoadingState />;
  }

  const renderAdvisorPanel = (targetPlatform: CreatorPlatform) => {
    const isIg = targetPlatform === "instagram";
    if (!isIg && !channel) {
      return (
        <PlatformConnectPrompt
          platform="youtube"
          featureName="best upload day & hour recommendations based on your channel viewers"
        />
      );
    }
    if (isIg && (!instagramOverview?.connected || !igSnapshot)) {
      return (
        <PlatformConnectPrompt
          platform="instagram"
          featureName="best day & time slots to post Instagram Reels for peak reach"
        />
      );
    }

    return (
      <>
        {error && (
          <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
            {error}
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-2">
          <RecommendedSlotCard
            title={`Next ${meta.shortSingular}`}
            badgeLabel={isIg ? "REEL (<90s)" : "SHORT (<60s)"}
            accent="rose"
            rec={schedule.shorts}
            onSelectScope={() => setScopeTab("short")}
            isSelected={scopeTab === "short"}
          />
          <RecommendedSlotCard
            title={`Next ${meta.longSingular}`}
            badgeLabel={isIg ? "FEED / CAROUSEL" : "LONG VIDEO"}
            accent="accent"
            rec={schedule.longForm}
            onSelectScope={() => setScopeTab("long")}
            isSelected={scopeTab === "long"}
          />
        </div>

        <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs
            label="Format schedule filter"
            value={scopeTab}
            onChange={setScopeTab}
            fullWidthOnMobile
            items={[
              {
                id: "short",
                label: `${meta.shortFormatLabel} (${schedule.shorts.sampleSize})`,
                tone: isIg ? "fuchsia" : "amber",
              },
              {
                id: "long",
                label: `${meta.longFormatLabel} (${schedule.longForm.sampleSize})`,
                tone: "accent",
              },
              {
                id: "all",
                label: `All Posts (${schedule.overall.sampleSize})`,
                tone: "pulse",
              },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] text-studio-muted">
              Timezone: {schedule.timeZone}
            </span>
            <CopyButton text={copySummaryText} label="Copy Upload Plan" />
          </div>
        </div>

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
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-studio-ink inline-flex items-center gap-1.5">
                      <Calendar className="h-4 w-4 text-studio-accent" />
                      Best Day of Week ({scopeTab === "short" ? "Shorts" : scopeTab === "long" ? "Long Videos" : "All"} &bull; {getGraphDateRangeLabel(graphRange)})
                    </h2>
                    <p className="text-[11px] text-studio-muted">
                      Average views and upload volume per weekday in {schedule.timeZone}
                    </p>
                  </div>
                  <GraphRangeButtons value={graphRange} onChange={setGraphRange} />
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
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-studio-ink inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-studio-amber" />
                      Best Time-of-Day Window ({getGraphDateRangeLabel(graphRange)})
                    </h2>
                    <p className="text-[11px] text-studio-muted">
                      When your viewers click and engage fastest after publishing
                    </p>
                  </div>
                  <GraphRangeButtons value={graphRange} onChange={setGraphRange} />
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
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-studio-ink inline-flex items-center gap-1.5">
                    <Flame className="h-4 w-4 text-studio-rose" />
                    Day &times; Time Performance Heatmap ({getGraphDateRangeLabel(graphRange)})
                  </h2>
                  <p className="text-[11px] text-studio-muted">
                    Highlights which day and time combinations drove peak views (dashed highlight = suggested next slot)
                  </p>
                </div>
                <GraphRangeButtons value={graphRange} onChange={setGraphRange} />
              </div>

              <div className="overflow-x-auto pb-1">
                <table className="w-full min-w-[640px] border-separate border-spacing-1.5 text-xs">
                  <thead>
                    <tr>
                      <th className="text-left font-mono text-[11px] text-studio-muted px-2 py-1">
                        Day
                      </th>
                      {TIME_WINDOWS.map((w) => (
                        <th
                          key={w.id}
                          className="text-center font-mono text-[10px] text-studio-muted px-2 py-1"
                        >
                          <div>{w.label}</div>
                          <div className="font-normal opacity-80">{w.shortRange}</div>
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
                              title={cell?.topTitle ? `Top in slot: ${cell.topTitle}` : "No uploads in slot"}
                              className={`rounded-lg px-2 py-2 text-center font-mono text-[11px] ${bgClass} ${
                                isTarget ? "ring-2 ring-studio-amber border border-studio-amber" : "border border-studio-border/60"
                              }`}
                            >
                              {count > 0 ? (
                                <div>
                                  <div>{avg.toLocaleString()}</div>
                                  <div className="text-[9px] opacity-80">{count}x</div>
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
        );
  };

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Best Day & Time to Post"
      pageSubtitle={
        platform === "instagram"
          ? igHandle
            ? `Instagram @${igHandle} • Best Reels Schedule (${schedule.timeZone})`
            : `Instagram Posting Timing (${schedule.timeZone})`
          : channel
          ? `${snapshot?.channelTitle || channel.title} • Next Upload Window (${schedule.timeZone})`
          : "Posting Timing Optimizer"
      }
      headerActions={<TimezoneSelect />}
    >
      <main className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
        <PlatformTabs
          platform={platform}
          onChange={setPlatform}
          youtubeBadge={channel ? `${snapshot?.videoCount ?? 0} videos` : null}
          instagramBadge={
            instagramOverview?.connected ? (igHandle ? `@${igHandle}` : "Connected") : null
          }
          youtubePanel={renderAdvisorPanel("youtube")}
          instagramPanel={renderAdvisorPanel("instagram")}
        />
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
