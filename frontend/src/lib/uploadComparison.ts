import type { ChannelVideoDto } from "../types/api";

export interface UploadCycleGap {
  index: number;
  newerVideo: ChannelVideoDto;
  olderVideo: ChannelVideoDto;
  gapHours: number;
  gapDays: number;
  formattedGap: string;
  deltaFromAvgDays: number;
  cadenceStatus: "faster" | "on_pace" | "slower";
}

export interface VideoAnalyticsSummary {
  video: ChannelVideoDto;
  views: number;
  ratingCount: number;
  ratingAverage: number;
  engagementRatePct: number;
  viewsPerDay: number;
  ageDays: number;
  titleLength: number;
  isTitleCrisp: boolean;
  commentsCount: number;
  watchTimeMinutes: number;
  avgViewDurationSeconds: number;
  subscribersGained: number;
}

export interface MetricDelta {
  label: string;
  leftDisplay: string;
  rightDisplay: string;
  leftValue: number;
  rightValue: number;
  deltaPct: number | null;
  winner: "left" | "right" | "tie";
  higherIsBetter: boolean;
}

export interface HeadToHeadComparison {
  left: VideoAnalyticsSummary;
  right: VideoAnalyticsSummary;
  gapBetweenHours: number | null;
  gapBetweenFormatted: string;
  metrics: MetricDelta[];
  takeaways: string[];
}

export type TopComparisonPreset = "top_pair" | "format_leaders" | "top_vs_latest" | "custom";

export function sortVideosChronological(videos: ChannelVideoDto[]): ChannelVideoDto[] {
  return [...videos].sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
}

export function sortVideosByViews(videos: ChannelVideoDto[]): ChannelVideoDto[] {
  return [...videos].sort((a, b) => b.views - a.views);
}

export function computeGapHours(newerIso: string | undefined, olderIso: string | undefined): number | null {
  if (!newerIso || !olderIso) return null;
  const newerMs = Date.parse(newerIso);
  const olderMs = Date.parse(olderIso);
  if (!Number.isFinite(newerMs) || !Number.isFinite(olderMs)) return null;
  const diffHours = Math.abs(newerMs - olderMs) / 3_600_000;
  return Math.round(diffHours * 10) / 10;
}

export function formatGapDuration(totalHours: number | null): string {
  if (totalHours === null || !Number.isFinite(totalHours)) return "—";
  const safeHours = Math.max(0, totalHours);
  const totalMinutes = Math.round(safeHours * 60);
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const days = Math.floor(safeHours / 24);
  const remHours = Math.floor(safeHours % 24);
  const remMinutes = totalMinutes % 60;
  if (days > 0) {
    return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  }
  return remMinutes > 0 ? `${remHours}h ${remMinutes}m` : `${remHours}h`;
}

export function buildUploadGaps(
  videos: ChannelVideoDto[],
  averageDaysBetweenUploads: number
): UploadCycleGap[] {
  const ordered = sortVideosChronological(videos);
  const gaps: UploadCycleGap[] = [];
  const avgDays = averageDaysBetweenUploads > 0 ? averageDaysBetweenUploads : computeAverageGapDays(ordered);

  for (let i = 0; i < ordered.length - 1; i++) {
    const newerVideo = ordered[i];
    const olderVideo = ordered[i + 1];
    const hours = computeGapHours(newerVideo.publishedAt, olderVideo.publishedAt);
    if (hours === null) continue;
    const gapDays = Math.round((hours / 24) * 10) / 10;
    const delta = Math.round((gapDays - avgDays) * 10) / 10;
    let cadenceStatus: "faster" | "on_pace" | "slower" = "on_pace";
    if (avgDays > 0) {
      if (gapDays <= avgDays * 0.85) cadenceStatus = "faster";
      else if (gapDays >= avgDays * 1.2) cadenceStatus = "slower";
    }
    gaps.push({
      index: i + 1,
      newerVideo,
      olderVideo,
      gapHours: hours,
      gapDays,
      formattedGap: formatGapDuration(hours),
      deltaFromAvgDays: delta,
      cadenceStatus,
    });
  }

  return gaps;
}

function computeAverageGapDays(orderedVideos: ChannelVideoDto[]): number {
  if (orderedVideos.length < 2) return 0;
  const newestMs = Date.parse(orderedVideos[0].publishedAt || "");
  const oldestMs = Date.parse(orderedVideos[orderedVideos.length - 1].publishedAt || "");
  if (!Number.isFinite(newestMs) || !Number.isFinite(oldestMs)) return 0;
  const days = Math.abs(newestMs - oldestMs) / 86_400_000 / (orderedVideos.length - 1);
  return Math.round(days * 10) / 10;
}

export function computeVideoSummary(
  video: ChannelVideoDto,
  referenceNowMs = Date.now()
): VideoAnalyticsSummary {
  const pubMs = Date.parse(video.publishedAt || "");
  const ageDays = Number.isFinite(pubMs)
    ? Math.max(0.25, Math.round((Math.max(0, referenceNowMs - pubMs) / 86_400_000) * 10) / 10)
    : 1;
  const views = Math.max(0, video.views ?? 0);
  const ratingCount = Math.max(0, video.ratingCount ?? 0);
  const engagementRatePct = views > 0 ? Math.round(((ratingCount / views) * 100) * 100) / 100 : 0;
  const viewsPerDay = Math.round((views / ageDays) * 10) / 10;

  return {
    video,
    views,
    ratingCount,
    ratingAverage: video.ratingAverage ?? 0,
    engagementRatePct,
    viewsPerDay,
    ageDays,
    titleLength: video.titleLength ?? video.title.length,
    isTitleCrisp: (video.titleLength ?? video.title.length) <= 60,
    commentsCount: video.commentsCount ?? 0,
    watchTimeMinutes: video.watchTimeMinutes ?? 0,
    avgViewDurationSeconds: video.avgViewDurationSeconds ?? 0,
    subscribersGained: video.subscribersGained ?? 0,
  };
}

function buildMetricDelta(
  label: string,
  leftValue: number,
  rightValue: number,
  leftDisplay: string,
  rightDisplay: string,
  higherIsBetter = true
): MetricDelta {
  const deltaPct =
    rightValue > 0 ? Math.round(((leftValue - rightValue) / rightValue) * 1000) / 10 : null;
  let winner: "left" | "right" | "tie" = "tie";
  if (Math.abs(leftValue - rightValue) > 1e-6) {
    if (higherIsBetter) {
      winner = leftValue > rightValue ? "left" : "right";
    } else {
      winner = leftValue < rightValue ? "left" : "right";
    }
  }
  return {
    label,
    leftDisplay,
    rightDisplay,
    leftValue,
    rightValue,
    deltaPct,
    winner,
    higherIsBetter,
  };
}

export function compareTwoVideos(
  leftRaw: ChannelVideoDto,
  rightRaw: ChannelVideoDto,
  referenceNowMs = Date.now()
): HeadToHeadComparison {
  const left = computeVideoSummary(leftRaw, referenceNowMs);
  const right = computeVideoSummary(rightRaw, referenceNowMs);
  const gapBetweenHours = computeGapHours(leftRaw.publishedAt, rightRaw.publishedAt);

  const metrics: MetricDelta[] = [
    buildMetricDelta(
      "Total Views",
      left.views,
      right.views,
      left.views.toLocaleString(),
      right.views.toLocaleString(),
      true
    ),
    buildMetricDelta(
      "Views / Day Velocity",
      left.viewsPerDay,
      right.viewsPerDay,
      `${left.viewsPerDay.toLocaleString()}/d`,
      `${right.viewsPerDay.toLocaleString()}/d`,
      true
    ),
    buildMetricDelta(
      "Likes / Ratings",
      left.ratingCount,
      right.ratingCount,
      left.ratingCount.toLocaleString(),
      right.ratingCount.toLocaleString(),
      true
    ),
    buildMetricDelta(
      "Engagement Rate",
      left.engagementRatePct,
      right.engagementRatePct,
      `${left.engagementRatePct.toFixed(2)}%`,
      `${right.engagementRatePct.toFixed(2)}%`,
      true
    ),
    buildMetricDelta(
      "Title Length (Mobile <=60)",
      left.titleLength,
      right.titleLength,
      `${left.titleLength}ch`,
      `${right.titleLength}ch`,
      false
    ),
  ];

  if (left.watchTimeMinutes > 0 || right.watchTimeMinutes > 0) {
    metrics.push(
      buildMetricDelta(
        "Watch Time",
        left.watchTimeMinutes,
        right.watchTimeMinutes,
        `${Math.round(left.watchTimeMinutes).toLocaleString()}m`,
        `${Math.round(right.watchTimeMinutes).toLocaleString()}m`,
        true
      )
    );
  }
  if (left.subscribersGained > 0 || right.subscribersGained > 0) {
    metrics.push(
      buildMetricDelta(
        "Subscribers Gained",
        left.subscribersGained,
        right.subscribersGained,
        `+${left.subscribersGained.toLocaleString()}`,
        `+${right.subscribersGained.toLocaleString()}`,
        true
      )
    );
  }

  const takeaways: string[] = [];
  if (left.views > right.views) {
    const pct = right.views > 0 ? Math.round(((left.views - right.views) / right.views) * 100) : 100;
    takeaways.push(`"${leftRaw.title}" leads by ${pct}% in total views (${left.views.toLocaleString()} vs ${right.views.toLocaleString()}).`);
  } else if (right.views > left.views) {
    const pct = left.views > 0 ? Math.round(((right.views - left.views) / left.views) * 100) : 100;
    takeaways.push(`"${rightRaw.title}" leads by ${pct}% in total views (${right.views.toLocaleString()} vs ${left.views.toLocaleString()}).`);
  }

  if (left.viewsPerDay > right.viewsPerDay * 1.15) {
    takeaways.push(`Stronger daily velocity on "${leftRaw.title}" (${left.viewsPerDay.toLocaleString()} views/day vs ${right.viewsPerDay.toLocaleString()}).`);
  } else if (right.viewsPerDay > left.viewsPerDay * 1.15) {
    takeaways.push(`Faster momentum on "${rightRaw.title}" (${right.viewsPerDay.toLocaleString()} views/day vs ${left.viewsPerDay.toLocaleString()}).`);
  }

  if (left.isTitleCrisp && !right.isTitleCrisp) {
    takeaways.push(`"${leftRaw.title}" stays mobile-crisp (${left.titleLength}ch <= 60ch), whereas "${rightRaw.title}" (${right.titleLength}ch) truncates on mobile.`);
  } else if (right.isTitleCrisp && !left.isTitleCrisp) {
    takeaways.push(`"${rightRaw.title}" fits cleanly on mobile (${right.titleLength}ch), while "${leftRaw.title}" (${left.titleLength}ch) gets cut off.`);
  }

  if (leftRaw.shortVideo !== rightRaw.shortVideo) {
    const shortSide = leftRaw.shortVideo ? left : right;
    const longSide = leftRaw.shortVideo ? right : left;
    takeaways.push(
      `Cross-format check: Short (${shortSide.views.toLocaleString()} views, ${shortSide.engagementRatePct}% eng) vs Long-Form (${longSide.views.toLocaleString()} views, ${longSide.engagementRatePct}% eng).`
    );
  }

  return {
    left,
    right,
    gapBetweenHours,
    gapBetweenFormatted: formatGapDuration(gapBetweenHours),
    metrics,
    takeaways,
  };
}

export function selectTopComparisonPair(
  videos: ChannelVideoDto[],
  preset: TopComparisonPreset
): { left: ChannelVideoDto | null; right: ChannelVideoDto | null; leftLabel: string; rightLabel: string } {
  if (videos.length === 0) {
    return { left: null, right: null, leftLabel: "Video A", rightLabel: "Video B" };
  }
  const byViews = sortVideosByViews(videos);
  const chronological = sortVideosChronological(videos);

  if (preset === "format_leaders") {
    const topLong = byViews.find((v) => !v.shortVideo) ?? byViews[0] ?? null;
    const topShort = byViews.find((v) => v.shortVideo) ?? byViews.find((v) => v.videoId !== topLong?.videoId) ?? null;
    return {
      left: topLong,
      right: topShort,
      leftLabel: topLong?.shortVideo ? "Top Short" : "Top Long-Form",
      rightLabel: topShort?.shortVideo ? "Top Short" : "Runner-Up",
    };
  }

  if (preset === "top_vs_latest") {
    const top = byViews[0] ?? null;
    const latest = chronological.find((v) => v.videoId !== top?.videoId) ?? chronological[0] ?? null;
    return {
      left: top,
      right: latest,
      leftLabel: "#1 Top Performer",
      rightLabel: "Latest Upload",
    };
  }

  const first = byViews[0] ?? null;
  const second = byViews[1] ?? null;
  return {
    left: first,
    right: second,
    leftLabel: "#1 Top Performer",
    rightLabel: "#2 Runner-Up",
  };
}
