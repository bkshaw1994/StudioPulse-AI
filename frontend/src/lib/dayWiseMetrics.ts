import type { ChannelVideoDto } from "../types/api";

export type DayFormatScope = "all" | "long" | "short";
export type DaySortKey = "newest" | "oldest" | "most_views" | "highest_engagement" | "most_uploads";

export interface DayWiseEntry {
  dateKey: string; // YYYY-MM-DD in target timezone
  displayDate: string; // e.g., "Fri, Dec 04, 2026"
  shortDateLabel: string; // e.g., "Dec 04"
  weekday: string; // e.g., "Fri"
  totalUploads: number;
  longCount: number;
  shortCount: number;
  totalViews: number;
  longViews: number;
  shortViews: number;
  totalRatings: number;
  engagementPct: number;
  totalWatchTimeMinutes: number;
  totalComments: number;
  totalSubscribersGained: number;
  videos: ChannelVideoDto[];
}

export interface DayWiseSummary {
  timeZone: string;
  activeUploadDays: number;
  totalDaysSpan: number;
  multiUploadDays: number;
  totalViews: number;
  totalUploads: number;
  avgViewsPerActiveDay: number;
  avgUploadsPerActiveDay: number;
  bestDay: DayWiseEntry | null;
  highestEngagementDay: DayWiseEntry | null;
}

export interface DayWiseReport {
  summary: DayWiseSummary;
  days: DayWiseEntry[];
}

function getDateKeyInZone(date: Date, timeZone: string): {
  dateKey: string;
  displayDate: string;
  shortDateLabel: string;
  weekday: string;
} {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
    }).formatToParts(date);
    const map = new Map(parts.map((p) => [p.type, p.value]));
    const yyyy = map.get("year") ?? String(date.getUTCFullYear());
    const mm = map.get("month") ?? String(date.getUTCMonth() + 1).padStart(2, "0");
    const dd = map.get("day") ?? String(date.getUTCDate()).padStart(2, "0");
    const weekday = map.get("weekday") ?? "Fri";

    const utcNoon = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), 12, 0, 0));
    const shortDateLabel = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "2-digit",
    }).format(utcNoon);
    const displayDate = `${weekday}, ${shortDateLabel}, ${yyyy}`;
    return { dateKey: `${yyyy}-${mm}-${dd}`, displayDate, shortDateLabel, weekday };
  } catch {
    const iso = date.toISOString().slice(0, 10);
    return {
      dateKey: iso,
      displayDate: iso,
      shortDateLabel: iso.slice(5),
      weekday: "—",
    };
  }
}

function addDaysToDateKey(dateKey: string, offsetDays: number): {
  dateKey: string;
  displayDate: string;
  shortDateLabel: string;
  weekday: string;
} {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays, 12, 0, 0));
  return getDateKeyInZone(dt, "UTC");
}

function diffDaysBetweenKeys(startKey: string, endKey: string): number {
  const [sy, sm, sd] = startKey.split("-").map(Number);
  const [ey, em, ed] = endKey.split("-").map(Number);
  const sMs = Date.UTC(sy, sm - 1, sd, 12, 0, 0);
  const eMs = Date.UTC(ey, em - 1, ed, 12, 0, 0);
  return Math.max(0, Math.round((eMs - sMs) / (1000 * 60 * 60 * 24)));
}

export function buildDayWiseReport(
  videos: ChannelVideoDto[],
  options?: {
    timeZone?: string;
    formatScope?: DayFormatScope;
    includeZeroDays?: boolean;
    maxCalendarSpanDays?: number;
  }
): DayWiseReport {
  const detectedTz =
    typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  const timeZone = options?.timeZone || detectedTz || "UTC";
  const formatScope = options?.formatScope ?? "all";
  const includeZeroDays = Boolean(options?.includeZeroDays);
  const maxSpan = options?.maxCalendarSpanDays ?? 45;

  const filtered = videos.filter((v) => {
    if (formatScope === "long" && v.shortVideo) return false;
    if (formatScope === "short" && !v.shortVideo) return false;
    return true;
  });

  const bucketMap = new Map<string, DayWiseEntry>();

  for (const video of filtered) {
    if (!video.publishedAt) continue;
    const ms = Date.parse(video.publishedAt);
    if (!Number.isFinite(ms)) continue;

    const info = getDateKeyInZone(new Date(ms), timeZone);
    const existing = bucketMap.get(info.dateKey);
    if (!existing) {
      bucketMap.set(info.dateKey, {
        dateKey: info.dateKey,
        displayDate: info.displayDate,
        shortDateLabel: info.shortDateLabel,
        weekday: info.weekday,
        totalUploads: 1,
        longCount: video.shortVideo ? 0 : 1,
        shortCount: video.shortVideo ? 1 : 0,
        totalViews: video.views,
        longViews: video.shortVideo ? 0 : video.views,
        shortViews: video.shortVideo ? video.views : 0,
        totalRatings: video.ratingCount,
        engagementPct: 0,
        totalWatchTimeMinutes: video.watchTimeMinutes ?? 0,
        totalComments: video.commentsCount ?? 0,
        totalSubscribersGained: video.subscribersGained ?? 0,
        videos: [video],
      });
    } else {
      existing.totalUploads += 1;
      if (video.shortVideo) {
        existing.shortCount += 1;
        existing.shortViews += video.views;
      } else {
        existing.longCount += 1;
        existing.longViews += video.views;
      }
      existing.totalViews += video.views;
      existing.totalRatings += video.ratingCount;
      existing.totalWatchTimeMinutes += video.watchTimeMinutes ?? 0;
      existing.totalComments += video.commentsCount ?? 0;
      existing.totalSubscribersGained += video.subscribersGained ?? 0;
      existing.videos.push(video);
    }
  }

  for (const entry of bucketMap.values()) {
    entry.engagementPct =
      entry.totalViews > 0
        ? Math.round(((entry.totalRatings / entry.totalViews) * 100) * 100) / 100
        : 0;
    entry.videos.sort((a, b) => b.views - a.views);
  }

  const activeKeys = [...bucketMap.keys()].sort((a, b) => a.localeCompare(b));
  let finalDays: DayWiseEntry[] = [];

  if (activeKeys.length > 0) {
    const minKey = activeKeys[0];
    const maxKey = activeKeys[activeKeys.length - 1];
    const fullSpan = diffDaysBetweenKeys(minKey, maxKey) + 1;

    if (includeZeroDays) {
      const clampedStartOffset = Math.max(0, fullSpan - maxSpan);
      const startKey =
        clampedStartOffset > 0 ? addDaysToDateKey(minKey, clampedStartOffset).dateKey : minKey;
      const clampedSpan = diffDaysBetweenKeys(startKey, maxKey) + 1;

      for (let i = 0; i < clampedSpan; i += 1) {
        const dayInfo = addDaysToDateKey(startKey, i);
        const found = bucketMap.get(dayInfo.dateKey);
        if (found) {
          finalDays.push(found);
        } else {
          finalDays.push({
            dateKey: dayInfo.dateKey,
            displayDate: dayInfo.displayDate,
            shortDateLabel: dayInfo.shortDateLabel,
            weekday: dayInfo.weekday,
            totalUploads: 0,
            longCount: 0,
            shortCount: 0,
            totalViews: 0,
            longViews: 0,
            shortViews: 0,
            totalRatings: 0,
            engagementPct: 0,
            totalWatchTimeMinutes: 0,
            totalComments: 0,
            totalSubscribersGained: 0,
            videos: [],
          });
        }
      }
    } else {
      finalDays = activeKeys.map((k) => bucketMap.get(k)!);
    }
  }

  const activeDays = [...bucketMap.values()];
  const totalViews = activeDays.reduce((s, d) => s + d.totalViews, 0);
  const totalUploads = activeDays.reduce((s, d) => s + d.totalUploads, 0);
  const multiUploadDays = activeDays.filter((d) => d.totalUploads >= 2).length;
  const totalDaysSpan =
    activeKeys.length > 0
      ? diffDaysBetweenKeys(activeKeys[0], activeKeys[activeKeys.length - 1]) + 1
      : 0;

  const bestDay =
    activeDays.length > 0
      ? [...activeDays].sort((a, b) => b.totalViews - a.totalViews)[0]
      : null;

  const engCandidates = activeDays.filter((d) => d.totalViews > 0);
  const highestEngagementDay =
    engCandidates.length > 0
      ? [...engCandidates].sort((a, b) => b.engagementPct - a.engagementPct)[0]
      : null;

  return {
    summary: {
      timeZone,
      activeUploadDays: activeDays.length,
      totalDaysSpan,
      multiUploadDays,
      totalViews,
      totalUploads,
      avgViewsPerActiveDay:
        activeDays.length > 0 ? Math.round(totalViews / activeDays.length) : 0,
      avgUploadsPerActiveDay:
        activeDays.length > 0
          ? Math.round((totalUploads / activeDays.length) * 10) / 10
          : 0,
      bestDay,
      highestEngagementDay,
    },
    days: finalDays,
  };
}

export function sortDayWiseEntries(days: DayWiseEntry[], sortBy: DaySortKey): DayWiseEntry[] {
  return [...days].sort((a, b) => {
    switch (sortBy) {
      case "oldest":
        return a.dateKey.localeCompare(b.dateKey);
      case "most_views":
        return b.totalViews - a.totalViews || b.dateKey.localeCompare(a.dateKey);
      case "highest_engagement":
        return b.engagementPct - a.engagementPct || b.totalViews - a.totalViews;
      case "most_uploads":
        return b.totalUploads - a.totalUploads || b.totalViews - a.totalViews;
      case "newest":
      default:
        return b.dateKey.localeCompare(a.dateKey);
    }
  });
}

function groupDayWiseEntriesByPeriod(
  days: DayWiseEntry[],
  period: "month" | "year"
): DayWiseEntry[] {
  const grouped = new Map<string, DayWiseEntry>();

  for (const day of days) {
    const periodKey = period === "month" ? day.dateKey.slice(0, 7) : day.dateKey.slice(0, 4);
    let bucket = grouped.get(periodKey);
    if (!bucket) {
      const [year, monthNumber = 1] = periodKey.split("-").map(Number);
      const label = new Intl.DateTimeFormat("en-US", {
        ...(period === "month" ? { month: "short" as const } : {}),
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
      bucket = {
        dateKey: periodKey,
        displayDate: label,
        shortDateLabel: label,
        weekday: period === "month" ? "Month" : "Year",
        totalUploads: 0,
        longCount: 0,
        shortCount: 0,
        totalViews: 0,
        longViews: 0,
        shortViews: 0,
        totalRatings: 0,
        engagementPct: 0,
        totalWatchTimeMinutes: 0,
        totalComments: 0,
        totalSubscribersGained: 0,
        videos: [],
      };
      grouped.set(periodKey, bucket);
    }

    bucket.totalUploads += day.totalUploads;
    bucket.longCount += day.longCount;
    bucket.shortCount += day.shortCount;
    bucket.totalViews += day.totalViews;
    bucket.longViews += day.longViews;
    bucket.shortViews += day.shortViews;
    bucket.totalRatings += day.totalRatings;
    bucket.totalWatchTimeMinutes += day.totalWatchTimeMinutes;
    bucket.totalComments += day.totalComments;
    bucket.totalSubscribersGained += day.totalSubscribersGained;
    bucket.videos.push(...day.videos);
  }

  return [...grouped.values()].map((bucket) => ({
    ...bucket,
    engagementPct:
      bucket.totalViews > 0
        ? Math.round((bucket.totalRatings / bucket.totalViews) * 10000) / 100
        : 0,
  }));
}

export function groupDayWiseEntriesByMonth(days: DayWiseEntry[]): DayWiseEntry[] {
  return groupDayWiseEntriesByPeriod(days, "month");
}

export function groupDayWiseEntriesByYear(days: DayWiseEntry[]): DayWiseEntry[] {
  return groupDayWiseEntriesByPeriod(days, "year");
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildDayWiseCsv(days: DayWiseEntry[]): string {
  const header = [
    "Date",
    "Weekday",
    "TotalUploads",
    "LongVideos",
    "Shorts",
    "TotalViews",
    "LongViews",
    "ShortsViews",
    "Ratings",
    "EngagementPct",
    "Titles",
  ].join(",");

  const rows = days.map((d) =>
    [
      d.dateKey,
      d.weekday,
      String(d.totalUploads),
      String(d.longCount),
      String(d.shortCount),
      String(d.totalViews),
      String(d.longViews),
      String(d.shortViews),
      String(d.totalRatings),
      String(d.engagementPct),
      escapeCsvCell(d.videos.map((v) => v.title).join(" | ")),
    ].join(",")
  );

  return [header, ...rows].join("\n");
}
