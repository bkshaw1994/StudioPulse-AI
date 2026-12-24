export type GraphDateRange = "7d" | "28d" | "all";

export interface TimestampedVideoLike {
  publishedAt?: string | null;
}

export interface DateKeyedEntryLike {
  dateKey: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function filterVideosByDateRange<T extends TimestampedVideoLike>(
  videos: readonly T[],
  range: GraphDateRange,
  nowMs: number = Date.now()
): T[] {
  if (range === "all") {
    return [...videos];
  }
  const days = range === "7d" ? 7 : 28;
  const cutoffMs = nowMs - days * DAY_MS;
  return videos.filter((video) => {
    if (!video.publishedAt) return false;
    const ms = Date.parse(video.publishedAt);
    return Number.isFinite(ms) && ms >= cutoffMs;
  });
}

export function filterDayEntriesByDateRange<T extends DateKeyedEntryLike>(
  entries: readonly T[],
  range: GraphDateRange,
  nowMs: number = Date.now()
): T[] {
  if (range === "all") {
    return [...entries];
  }
  const days = range === "7d" ? 7 : 28;
  const cutoffKey = new Date(nowMs - (days - 1) * DAY_MS).toISOString().slice(0, 10);
  return entries.filter((entry) => entry.dateKey >= cutoffKey);
}

export function getGraphDateRangeLabel(range: GraphDateRange): string {
  switch (range) {
    case "7d":
      return "Last 7 Days";
    case "28d":
      return "Last 28 Days";
    case "all":
    default:
      return "All Time";
  }
}
