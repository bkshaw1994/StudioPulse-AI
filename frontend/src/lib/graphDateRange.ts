import type { ChannelVideoDto } from "../types/api";

export type GraphDateRange = 7 | 28 | "all";

export function describeGraphDateRange(range: GraphDateRange): string {
  return range === "all" ? "all time" : `the last ${range} days`;
}

export function formatGraphDateRange(range: GraphDateRange): string {
  return range === "all" ? "All Time" : `Last ${range} Days`;
}

export function filterVideosByDateRange(
  videos: ChannelVideoDto[],
  range: GraphDateRange,
  now = Date.now()
): ChannelVideoDto[] {
  if (range === "all") {
    return videos;
  }

  const start = now - range * 24 * 60 * 60 * 1000;
  return videos.filter((video) => {
    const publishedAt = Date.parse(video.publishedAt);
    return Number.isFinite(publishedAt) && publishedAt >= start && publishedAt <= now;
  });
}
