import type { ChannelVideoDto } from "../types/api";

export const SHORT_TITLE_LIMIT = 50;
export const LONG_TITLE_LIMIT = 60;
export const LONG_DESC_MIN_CHARS = 60;

export type ContentFormat = "long" | "short";

export interface FormatMetrics {
  format: ContentFormat;
  count: number;
  totalViews: number;
  avgViews: number;
  medianViews: number;
  maxViews: number;
  totalRatings: number;
  avgEngagementPct: number;
  titleLimit: number;
  avgTitleLength: number;
  crispTitlesCount: number;
  truncatedTitlesCount: number;
  outperformingCount: number;
  needsOptimizationCount: number;
  /** For Long-Form: descriptions >= 60 chars. For Shorts: videos tagged with #short / #shorts. */
  formatPackagingReadyCount: number;
  avgDurationSeconds: number;
  totalWatchTimeHours: number;
  avgViewDurationSeconds: number;
  avgCompletionPct: number;
  totalComments: number;
  totalSubscribersGained: number;
  captionsReadyCount: number;
  avgUploadGapDays: number;
  topPerformer: ChannelVideoDto | null;
  lowestPerformer: ChannelVideoDto | null;
}

export function getTitleLimitForVideo(video: Pick<ChannelVideoDto, "shortVideo">): number {
  return video.shortVideo ? SHORT_TITLE_LIMIT : LONG_TITLE_LIMIT;
}

export function hasShortHashtag(video: Pick<ChannelVideoDto, "title" | "descriptionSnippet">): boolean {
  const haystack = `${video.title || ""} ${video.descriptionSnippet || ""}`.toLowerCase();
  return haystack.includes("#short");
}

export function hasLongSeoDescription(video: Pick<ChannelVideoDto, "descriptionSnippet">): boolean {
  return (video.descriptionSnippet || "").trim().length >= LONG_DESC_MIN_CHARS;
}

export function videoNeedsOptimization(video: ChannelVideoDto, formatAvgViews: number): boolean {
  const baseline = Math.max(0, formatAvgViews);
  if (baseline > 0 && video.views < baseline) {
    return true;
  }
  if (video.titleLength > getTitleLimitForVideo(video)) {
    return true;
  }
  if (!video.shortVideo && !hasLongSeoDescription(video)) {
    return true;
  }
  return false;
}

export function formatAvgDeltaPct(views: number, formatAvgViews: number): number {
  const denom = Math.max(1, formatAvgViews);
  return Math.round(((views - formatAvgViews) / denom) * 100);
}

export function formatVideoDuration(seconds?: number): string {
  const total = Math.max(0, Math.round(seconds ?? 0));
  if (total <= 0) return "—";
  if (total < 60) return `${total}s`;
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function computeAverageGapDays(videos: ChannelVideoDto[]): number {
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

export function computeFormatMetrics(videos: ChannelVideoDto[], format: ContentFormat): FormatMetrics {
  const titleLimit = format === "short" ? SHORT_TITLE_LIMIT : LONG_TITLE_LIMIT;
  const count = videos.length;
  if (count === 0) {
    return {
      format,
      count: 0,
      totalViews: 0,
      avgViews: 0,
      medianViews: 0,
      maxViews: 0,
      totalRatings: 0,
      avgEngagementPct: 0,
      titleLimit,
      avgTitleLength: 0,
      crispTitlesCount: 0,
      truncatedTitlesCount: 0,
      outperformingCount: 0,
      needsOptimizationCount: 0,
      formatPackagingReadyCount: 0,
      avgDurationSeconds: 0,
      totalWatchTimeHours: 0,
      avgViewDurationSeconds: 0,
      avgCompletionPct: 0,
      totalComments: 0,
      totalSubscribersGained: 0,
      captionsReadyCount: 0,
      avgUploadGapDays: 0,
      topPerformer: null,
      lowestPerformer: null,
    };
  }

  const totalViews = videos.reduce((acc, v) => acc + v.views, 0);
  const avgViews = Math.round((totalViews / count) * 10) / 10;
  const sortedByViews = [...videos].sort((a, b) => a.views - b.views);
  const mid = Math.floor(count / 2);
  const medianViews =
    count % 2 === 0
      ? Math.round((sortedByViews[mid - 1].views + sortedByViews[mid].views) / 2)
      : sortedByViews[mid].views;
  const maxViews = sortedByViews[sortedByViews.length - 1].views;

  const totalRatings = videos.reduce((acc, v) => acc + v.ratingCount, 0);
  const avgEngagementPct =
    totalViews > 0 ? Math.round(((totalRatings / totalViews) * 100) * 100) / 100 : 0;

  const avgTitleLength = Math.round(
    videos.reduce((acc, v) => acc + v.titleLength, 0) / count
  );
  const crispTitlesCount = videos.filter((v) => v.titleLength <= titleLimit).length;
  const truncatedTitlesCount = count - crispTitlesCount;

  const outperformingCount = videos.filter((v) => v.views >= avgViews).length;
  const needsOptimizationCount = videos.filter((v) => videoNeedsOptimization(v, avgViews)).length;

  const formatPackagingReadyCount =
    format === "short"
      ? videos.filter((v) => hasShortHashtag(v)).length
      : videos.filter((v) => hasLongSeoDescription(v)).length;

  const withDuration = videos.filter((v) => (v.durationSeconds ?? 0) > 0);
  const avgDurationSeconds =
    withDuration.length > 0
      ? Math.round(
          withDuration.reduce((acc, v) => acc + (v.durationSeconds ?? 0), 0) / withDuration.length
        )
      : 0;

  const totalWatchTimeMinutes = videos.reduce((acc, v) => acc + (v.watchTimeMinutes ?? 0), 0);
  const totalWatchTimeHours = Math.round((totalWatchTimeMinutes / 60) * 10) / 10;

  const withAvgViewDur = videos.filter((v) => (v.avgViewDurationSeconds ?? 0) > 0);
  const avgViewDurationSeconds =
    withAvgViewDur.length > 0
      ? Math.round(
          (withAvgViewDur.reduce((acc, v) => acc + (v.avgViewDurationSeconds ?? 0), 0) /
            withAvgViewDur.length) *
            10
        ) / 10
      : 0;

  const withCompletion = videos.filter(
    (v) => (v.durationSeconds ?? 0) > 0 && (v.avgViewDurationSeconds ?? 0) > 0
  );
  const avgCompletionPct =
    withCompletion.length > 0
      ? Math.round(
          (withCompletion.reduce(
            (acc, v) =>
              acc + ((v.avgViewDurationSeconds ?? 0) / Math.max(1, v.durationSeconds ?? 1)) * 100,
            0
          ) /
            withCompletion.length) *
            10
        ) / 10
      : 0;

  const totalComments = videos.reduce((acc, v) => acc + (v.commentsCount ?? 0), 0);
  const totalSubscribersGained = videos.reduce((acc, v) => acc + (v.subscribersGained ?? 0), 0);
  const captionsReadyCount = videos.filter((v) => Boolean(v.hasCaptions)).length;

  return {
    format,
    count,
    totalViews,
    avgViews,
    medianViews,
    maxViews,
    totalRatings,
    avgEngagementPct,
    titleLimit,
    avgTitleLength,
    crispTitlesCount,
    truncatedTitlesCount,
    outperformingCount,
    needsOptimizationCount,
    formatPackagingReadyCount,
    avgDurationSeconds,
    totalWatchTimeHours,
    avgViewDurationSeconds,
    avgCompletionPct,
    totalComments,
    totalSubscribersGained,
    captionsReadyCount,
    avgUploadGapDays: computeAverageGapDays(videos),
    topPerformer: sortedByViews[sortedByViews.length - 1],
    lowestPerformer: sortedByViews[0],
  };
}
