import type { ChannelVideoDto } from "../types/api";

function computeAvgDeltaPct(views: number, avgViews: number): number {
  const denom = Math.max(1, avgViews);
  return Math.round(((views - avgViews) / denom) * 100);
}

function computeAvgCadenceDays(videos: ChannelVideoDto[]): number {
  const timestamps = videos
    .map((v) => (v.publishedAt ? Date.parse(v.publishedAt) : Number.NaN))
    .filter((ms) => Number.isFinite(ms))
    .sort((a, b) => a - b);
  if (timestamps.length < 2) return 0;
  let totalDiffDays = 0;
  for (let i = 1; i < timestamps.length; i += 1) {
    totalDiffDays += (timestamps[i] - timestamps[i - 1]) / (1000 * 60 * 60 * 24);
  }
  return Math.round((totalDiffDays / (timestamps.length - 1)) * 10) / 10;
}

export interface TimeWindowDef {
  id: string;
  label: string;
  shortRange: string;
  startHour: number;
  endHour: number; // exclusive; wraps around midnight if endHour < startHour
  recommendedHour: number;
}

export const TIME_WINDOWS: TimeWindowDef[] = [
  {
    id: "early_morning",
    label: "Early Morning",
    shortRange: "6 AM – 9 AM",
    startHour: 6,
    endHour: 9,
    recommendedHour: 7,
  },
  {
    id: "late_morning",
    label: "Late Morning",
    shortRange: "9 AM – 12 PM",
    startHour: 9,
    endHour: 12,
    recommendedHour: 10,
  },
  {
    id: "afternoon",
    label: "Afternoon",
    shortRange: "12 PM – 4 PM",
    startHour: 12,
    endHour: 16,
    recommendedHour: 14,
  },
  {
    id: "evening_prime",
    label: "Evening Prime",
    shortRange: "4 PM – 8 PM",
    startHour: 16,
    endHour: 20,
    recommendedHour: 18,
  },
  {
    id: "night",
    label: "Night Peak",
    shortRange: "8 PM – 11 PM",
    startHour: 20,
    endHour: 23,
    recommendedHour: 21,
  },
  {
    id: "late_night",
    label: "Late Night",
    shortRange: "11 PM – 6 AM",
    startHour: 23,
    endHour: 6,
    recommendedHour: 23,
  },
];

// Monday-first display order mapping back to JS weekday (0=Sun..6=Sat)
export const WEEKDAY_ORDER: Array<{ dayIndex: number; shortName: string; fullName: string }> = [
  { dayIndex: 1, shortName: "Mon", fullName: "Monday" },
  { dayIndex: 2, shortName: "Tue", fullName: "Tuesday" },
  { dayIndex: 3, shortName: "Wed", fullName: "Wednesday" },
  { dayIndex: 4, shortName: "Thu", fullName: "Thursday" },
  { dayIndex: 5, shortName: "Fri", fullName: "Friday" },
  { dayIndex: 6, shortName: "Sat", fullName: "Saturday" },
  { dayIndex: 0, shortName: "Sun", fullName: "Sunday" },
];

const SHORT_DAY_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export interface DayScheduleStat {
  dayIndex: number;
  shortName: string;
  fullName: string;
  count: number;
  totalViews: number;
  avgViews: number;
  avgEngagementPct: number;
  liftPct: number;
  isBest: boolean;
}

export interface TimeWindowStat {
  id: string;
  label: string;
  shortRange: string;
  recommendedHour: number;
  count: number;
  totalViews: number;
  avgViews: number;
  avgEngagementPct: number;
  liftPct: number;
  isBest: boolean;
}

export interface HeatmapCell {
  dayIndex: number;
  windowId: string;
  count: number;
  avgViews: number;
  topTitle: string | null;
}

export interface FormatScheduleRecommendation {
  format: "all" | "long" | "short";
  sampleSize: number;
  confidence: "data-backed" | "early-signal" | "benchmark-fallback";
  bestDayIndex: number;
  bestDayName: string;
  bestHour24: number;
  bestTimeFormatted: string;
  bestWindowId: string;
  bestWindowLabel: string;
  publishLeadHourFormatted: string;
  nextUploadDateIso: string;
  nextUploadDisplay: string;
  daysFromNowLabel: string;
  avgCadenceDays: number;
  expectedLiftPct: number;
  rationale: string;
  dayStats: DayScheduleStat[];
  windowStats: TimeWindowStat[];
  heatmap: HeatmapCell[];
}

export interface ChannelUploadScheduleReport {
  timeZone: string;
  overall: FormatScheduleRecommendation;
  longForm: FormatScheduleRecommendation;
  shorts: FormatScheduleRecommendation;
}

export function formatHour12(hour24: number): string {
  const h = ((Math.floor(hour24) % 24) + 24) % 24;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
}

export function getWindowForHour(hour24: number): TimeWindowDef {
  const h = ((Math.floor(hour24) % 24) + 24) % 24;
  for (const win of TIME_WINDOWS) {
    if (win.startHour < win.endHour) {
      if (h >= win.startHour && h < win.endHour) return win;
    } else if (h >= win.startHour || h < win.endHour) {
      return win;
    }
  }
  return TIME_WINDOWS[3];
}

export function extractLocalZonedParts(
  date: Date,
  timeZone: string
): {
  dayIndex: number;
  hour24: number;
  year: number;
  month: number;
  dayOfMonth: number;
} {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const lookup = new Map(parts.map((p) => [p.type, p.value]));
    const weekdayStr = lookup.get("weekday") ?? "Fri";
    const dayIndex = SHORT_DAY_TO_INDEX[weekdayStr] ?? date.getUTCDay();
    const rawHour = Number(lookup.get("hour") ?? "18");
    const hour24 = Number.isFinite(rawHour) ? rawHour % 24 : 18;
    const year = Number(lookup.get("year") ?? date.getUTCFullYear());
    const month = Number(lookup.get("month") ?? date.getUTCMonth() + 1);
    const dayOfMonth = Number(lookup.get("day") ?? date.getUTCDate());
    return { dayIndex, hour24, year, month, dayOfMonth };
  } catch {
    return {
      dayIndex: date.getUTCDay(),
      hour24: date.getUTCHours(),
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      dayOfMonth: date.getUTCDate(),
    };
  }
}

function computeNextDateForDayAndHour(
  now: Date,
  timeZone: string,
  targetDayIndex: number,
  targetHour24: number,
  minDaysDelay: number
): { dateIso: string; displayDate: string; daysFromNowLabel: string } {
  const nowParts = extractLocalZonedParts(now, timeZone);
  let daysAhead = (targetDayIndex - nowParts.dayIndex + 7) % 7;

  // If the best slot falls earlier today, advance by 7 days
  if (daysAhead === 0 && nowParts.hour24 >= targetHour24) {
    daysAhead = 7;
  }
  while (daysAhead < minDaysDelay) {
    daysAhead += 7;
  }

  // Approximate the future calendar day using UTC noon arithmetic in target TZ
  const targetInstant = new Date(
    Date.UTC(nowParts.year, nowParts.month - 1, nowParts.dayOfMonth + daysAhead, 12, 0, 0)
  );
  const yyyy = targetInstant.getUTCFullYear();
  const mm = String(targetInstant.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(targetInstant.getUTCDate()).padStart(2, "0");
  const dateIso = `${yyyy}-${mm}-${dd}`;

  const monthDay = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(targetInstant);

  const daysFromNowLabel =
    daysAhead === 0 ? "Today" : daysAhead === 1 ? "Tomorrow" : `In ${daysAhead} days`;

  return {
    dateIso,
    displayDate: `${monthDay} at ${formatHour12(targetHour24)}`,
    daysFromNowLabel,
  };
}

function buildFallbackRecommendation(
  format: "all" | "long" | "short",
  timeZone: string,
  now: Date
): FormatScheduleRecommendation {
  const bestDayIndex = format === "short" ? 6 : 5; // Saturday for Shorts, Friday for Long/All
  const bestDayName = format === "short" ? "Saturday" : "Friday";
  const bestWin =
    format === "short"
      ? TIME_WINDOWS[4] // Night Peak 8-11 PM
      : TIME_WINDOWS[3]; // Evening Prime 4-8 PM
  const bestHour24 = format === "short" ? 20 : 18;
  const next = computeNextDateForDayAndHour(now, timeZone, bestDayIndex, bestHour24, 0);

  return {
    format,
    sampleSize: 0,
    confidence: "benchmark-fallback",
    bestDayIndex,
    bestDayName,
    bestHour24,
    bestTimeFormatted: formatHour12(bestHour24),
    bestWindowId: bestWin.id,
    bestWindowLabel: `${bestWin.label} (${bestWin.shortRange})`,
    publishLeadHourFormatted: formatHour12((bestHour24 + 22) % 24),
    nextUploadDateIso: next.dateIso,
    nextUploadDisplay: next.displayDate,
    daysFromNowLabel: next.daysFromNowLabel,
    avgCadenceDays: format === "short" ? 2 : 5,
    expectedLiftPct: 0,
    rationale:
      format === "short"
        ? "Not enough historical Shorts timestamps yet — recommending Saturday evening Shorts peak (8:00 PM) when mobile scroll traffic surges."
        : "Not enough historical upload timestamps yet — recommending Friday Evening Prime (6:00 PM) ahead of weekend watch-time sessions.",
    dayStats: WEEKDAY_ORDER.map((d) => ({
      dayIndex: d.dayIndex,
      shortName: d.shortName,
      fullName: d.fullName,
      count: 0,
      totalViews: 0,
      avgViews: 0,
      avgEngagementPct: 0,
      liftPct: 0,
      isBest: d.dayIndex === bestDayIndex,
    })),
    windowStats: TIME_WINDOWS.map((w) => ({
      id: w.id,
      label: w.label,
      shortRange: w.shortRange,
      recommendedHour: w.recommendedHour,
      count: 0,
      totalViews: 0,
      avgViews: 0,
      avgEngagementPct: 0,
      liftPct: 0,
      isBest: w.id === bestWin.id,
    })),
    heatmap: WEEKDAY_ORDER.flatMap((d) =>
      TIME_WINDOWS.map((w) => ({
        dayIndex: d.dayIndex,
        windowId: w.id,
        count: 0,
        avgViews: 0,
        topTitle: null,
      }))
    ),
  };
}

export function recommendForFormat(
  videos: ChannelVideoDto[],
  format: "all" | "long" | "short",
  timeZone: string,
  now: Date
): FormatScheduleRecommendation {
  const dated = videos
    .map((video) => {
      const parsedMs = video.publishedAt ? Date.parse(video.publishedAt) : Number.NaN;
      if (!Number.isFinite(parsedMs)) return null;
      const parts = extractLocalZonedParts(new Date(parsedMs), timeZone);
      const windowDef = getWindowForHour(parts.hour24);
      return { video, parts, windowDef, parsedMs };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  if (dated.length === 0) {
    return buildFallbackRecommendation(format, timeZone, now);
  }

  const formatAvgViews =
    dated.reduce((acc, item) => acc + item.video.views, 0) / dated.length;
  const confidence: FormatScheduleRecommendation["confidence"] =
    dated.length >= 4 ? "data-backed" : "early-signal";

  // Day-of-week aggregation
  const dayBuckets = new Map<number, typeof dated>();
  for (const d of WEEKDAY_ORDER) {
    dayBuckets.set(d.dayIndex, []);
  }
  for (const entry of dated) {
    dayBuckets.get(entry.parts.dayIndex)?.push(entry);
  }

  const scoredDays = WEEKDAY_ORDER.map((d) => {
    const items = dayBuckets.get(d.dayIndex) ?? [];
    const count = items.length;
    const totalViews = items.reduce((s, x) => s + x.video.views, 0);
    const totalRatings = items.reduce((s, x) => s + x.video.ratingCount, 0);
    const avgViews = count > 0 ? Math.round(totalViews / count) : 0;
    const avgEngagementPct =
      totalViews > 0 ? Math.round(((totalRatings / totalViews) * 100) * 100) / 100 : 0;
    const liftPct = count > 0 ? computeAvgDeltaPct(avgViews, formatAvgViews) : 0;
    // Slight confidence factor rewards repeatable slots (avgViews * (1 + min(0.15, (count-1)*0.05)))
    const score =
      count > 0
        ? avgViews * (1 + Math.min(0.15, (count - 1) * 0.05)) * (1 + Math.min(0.1, avgEngagementPct / 100))
        : -1;
    return {
      ...d,
      count,
      totalViews,
      avgViews,
      avgEngagementPct,
      liftPct,
      score,
    };
  });

  const bestDayEntry =
    [...scoredDays].sort((a, b) => b.score - a.score)[0] ?? scoredDays[4];

  // Time-window aggregation
  const winBuckets = new Map<string, typeof dated>();
  for (const w of TIME_WINDOWS) {
    winBuckets.set(w.id, []);
  }
  for (const entry of dated) {
    winBuckets.get(entry.windowDef.id)?.push(entry);
  }

  const scoredWindows = TIME_WINDOWS.map((w) => {
    const items = winBuckets.get(w.id) ?? [];
    const count = items.length;
    const totalViews = items.reduce((s, x) => s + x.video.views, 0);
    const totalRatings = items.reduce((s, x) => s + x.video.ratingCount, 0);
    const avgViews = count > 0 ? Math.round(totalViews / count) : 0;
    const avgEngagementPct =
      totalViews > 0 ? Math.round(((totalRatings / totalViews) * 100) * 100) / 100 : 0;
    const liftPct = count > 0 ? computeAvgDeltaPct(avgViews, formatAvgViews) : 0;
    const score =
      count > 0
        ? avgViews * (1 + Math.min(0.15, (count - 1) * 0.05)) * (1 + Math.min(0.1, avgEngagementPct / 100))
        : -1;
    return {
      ...w,
      count,
      totalViews,
      avgViews,
      avgEngagementPct,
      liftPct,
      score,
    };
  });

  const bestWinEntry =
    [...scoredWindows].sort((a, b) => b.score - a.score)[0] ?? scoredWindows[3];

  // Derive exact best hour inside winning window (view-weighted average hour)
  const winningWindowItems = winBuckets.get(bestWinEntry.id) ?? [];
  let bestHour24 = bestWinEntry.recommendedHour;
  if (winningWindowItems.length > 0) {
    const bestSingleInWindow = [...winningWindowItems].sort(
      (a, b) => b.video.views - a.video.views
    )[0];
    bestHour24 = bestSingleInWindow.parts.hour24;
  }

  // Heatmap Day x Window
  const heatmap: HeatmapCell[] = [];
  for (const d of WEEKDAY_ORDER) {
    for (const w of TIME_WINDOWS) {
      const cellItems = dated.filter(
        (x) => x.parts.dayIndex === d.dayIndex && x.windowDef.id === w.id
      );
      const count = cellItems.length;
      const avgViews =
        count > 0
          ? Math.round(cellItems.reduce((s, x) => s + x.video.views, 0) / count)
          : 0;
      const topTitle =
        count > 0
          ? [...cellItems].sort((a, b) => b.video.views - a.video.views)[0].video.title
          : null;
      heatmap.push({
        dayIndex: d.dayIndex,
        windowId: w.id,
        count,
        avgViews,
        topTitle,
      });
    }
  }

  const avgCadenceDays = computeAvgCadenceDays(dated.map((x) => x.video));
  const latestUploadMs = Math.max(...dated.map((x) => x.parsedMs));
  const hoursSinceLast = (now.getTime() - latestUploadMs) / (1000 * 60 * 60);
  // Suggest at least tomorrow if creator uploaded within the last 12 hours
  const minDelay = hoursSinceLast >= 0 && hoursSinceLast < 12 ? 1 : 0;

  const nextSlot = computeNextDateForDayAndHour(
    now,
    timeZone,
    bestDayEntry.dayIndex,
    bestHour24,
    minDelay
  );

  const expectedLiftPct = Math.max(bestDayEntry.liftPct, bestWinEntry.liftPct);
  const formatLabel =
    format === "short" ? "Shorts" : format === "long" ? "Long-Form" : "overall channel";

  const rationale =
    confidence === "early-signal"
      ? `Based on your first ${dated.length} ${formatLabel} upload(s), ${bestDayEntry.fullName} around ${formatHour12(bestHour24)} delivered your strongest view volume (${bestDayEntry.avgViews.toLocaleString()} avg views). Publish more slots across the week to sharpen confidence.`
      : `Across ${dated.length} analyzed ${formatLabel} uploads, ${bestDayEntry.fullName} posts average ${bestDayEntry.avgViews.toLocaleString()} views (${bestDayEntry.liftPct >= 0 ? "+" : ""}${bestDayEntry.liftPct}% vs ${formatLabel} avg) and ${bestWinEntry.label} (${bestWinEntry.shortRange}) peaks at ${bestWinEntry.avgViews.toLocaleString()} avg views (${bestWinEntry.avgEngagementPct}% engagement).`;

  return {
    format,
    sampleSize: dated.length,
    confidence,
    bestDayIndex: bestDayEntry.dayIndex,
    bestDayName: bestDayEntry.fullName,
    bestHour24,
    bestTimeFormatted: formatHour12(bestHour24),
    bestWindowId: bestWinEntry.id,
    bestWindowLabel: `${bestWinEntry.label} (${bestWinEntry.shortRange})`,
    publishLeadHourFormatted: formatHour12((bestHour24 + 22) % 24),
    nextUploadDateIso: nextSlot.dateIso,
    nextUploadDisplay: nextSlot.displayDate,
    daysFromNowLabel: nextSlot.daysFromNowLabel,
    avgCadenceDays,
    expectedLiftPct,
    rationale,
    dayStats: scoredDays.map(({ score: _score, ...rest }) => ({
      ...rest,
      isBest: rest.dayIndex === bestDayEntry.dayIndex,
    })),
    windowStats: scoredWindows.map(({ score: _score, startHour: _s, endHour: _e, ...rest }) => ({
      ...rest,
      isBest: rest.id === bestWinEntry.id,
    })),
    heatmap,
  };
}

export function analyzeUploadSchedule(
  videos: ChannelVideoDto[],
  options?: { timeZone?: string; now?: Date }
): ChannelUploadScheduleReport {
  const detectedTz =
    typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const timeZone = options?.timeZone || detectedTz || "UTC";
  const now = options?.now ?? new Date();

  const longVideos = videos.filter((v) => !v.shortVideo);
  const shortVideos = videos.filter((v) => v.shortVideo);

  return {
    timeZone,
    overall: recommendForFormat(videos, "all", timeZone, now),
    longForm: recommendForFormat(longVideos, "long", timeZone, now),
    shorts: recommendForFormat(shortVideos, "short", timeZone, now),
  };
}
