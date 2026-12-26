import type { ChannelVideoDto } from "../types/api";

export interface UploadPeriodGroup {
  key: string;
  label: string;
  videos: ChannelVideoDto[];
  longCount: number;
  shortCount: number;
  longAverageViews: number;
  shortAverageViews: number;
}

export function groupVideosByPeriod(
  videos: ChannelVideoDto[],
  period: "month" | "year"
): UploadPeriodGroup[] {
  const grouped = new Map<string, ChannelVideoDto[]>();

  for (const video of videos) {
    const publishedAt = Date.parse(video.publishedAt);
    const key = Number.isFinite(publishedAt)
      ? new Date(publishedAt).toISOString().slice(0, period === "month" ? 7 : 4)
      : "undated";
    const periodVideos = grouped.get(key) ?? [];
    periodVideos.push(video);
    grouped.set(key, periodVideos);
  }

  return [...grouped].map(([key, periodVideos]) => {
    const longVideos = periodVideos.filter((video) => !video.shortVideo);
    const shortVideos = periodVideos.filter((video) => video.shortVideo);
    const longViews = longVideos.reduce((sum, video) => sum + video.views, 0);
    const shortViews = shortVideos.reduce((sum, video) => sum + video.views, 0);
    const label =
      key === "undated"
        ? "Undated"
        : period === "month"
        ? new Intl.DateTimeFormat("en-US", {
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          }).format(new Date(`${key}-01T00:00:00Z`))
        : key;

    return {
      key,
      label,
      videos: periodVideos,
      longCount: longVideos.length,
      shortCount: shortVideos.length,
      longAverageViews: longVideos.length > 0 ? longViews / longVideos.length : 0,
      shortAverageViews: shortVideos.length > 0 ? shortViews / shortVideos.length : 0,
    };
  });
}

export function groupItemsWeekly<T>(
  items: T[],
  getDateInput: (item: T) => string,
  mergeWeek: (weekItems: T[], weekLabel: string, weekKey: string) => T
): T[] {
  const buckets = new Map<string, { label: string; items: T[] }>();
  for (const item of items) {
    const ms = Date.parse(getDateInput(item));
    if (!Number.isFinite(ms)) continue;
    const d = new Date(ms);
    const day = d.getUTCDay();
    const diffToMonday = (day + 6) % 7;
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diffToMonday));
    const weekKey = monday.toISOString().slice(0, 10);
    const label = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(monday);
    const existing = buckets.get(weekKey);
    if (existing) {
      existing.items.push(item);
    } else {
      buckets.set(weekKey, { label, items: [item] });
    }
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekKey, bucket]) => mergeWeek(bucket.items, bucket.label, weekKey));
}
