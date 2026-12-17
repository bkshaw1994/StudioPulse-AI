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
