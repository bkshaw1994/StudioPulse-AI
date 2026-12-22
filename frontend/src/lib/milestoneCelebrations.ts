import type { ChannelSnapshotDto } from "../types/api";
import { parseSubscriberCount, SUBSCRIBER_RANKS } from "./creatorRank.ts";
import { extractChannelLikesCount } from "./liveStats.ts";

export type CelebrationMetric =
  | "subscribers"
  | "channel_views"
  | "channel_likes"
  | "video_views"
  | "video_likes"
  | "short_likes";

export interface ShareableMilestone {
  id: string;
  metric: CelebrationMetric;
  label: string;
  title: string;
  value: number;
  videoUrl?: string;
}

const CHANNEL_VIEW_THRESHOLDS = [
  { value: 1_000, label: "1K channel views" },
  { value: 10_000, label: "10K channel views" },
  { value: 100_000, label: "100K channel views" },
  { value: 1_000_000, label: "1M channel views" },
  { value: 10_000_000, label: "10M channel views" },
];

const VIDEO_VIEW_THRESHOLDS = [
  { value: 1_000, label: "1K video views" },
  { value: 10_000, label: "10K video views" },
  { value: 100_000, label: "100K video views" },
  { value: 1_000_000, label: "1M video views" },
];

const SINGLE_LIKE_THRESHOLDS = [
  { value: 25, labelSuffix: "likes" },
  { value: 50, labelSuffix: "likes" },
  { value: 100, labelSuffix: "likes" },
  { value: 500, labelSuffix: "likes" },
  { value: 1_000, labelSuffix: "likes" },
  { value: 10_000, labelSuffix: "likes" },
];

const CHANNEL_LIKE_THRESHOLDS = [
  { value: 100, label: "100 channel likes" },
  { value: 500, label: "500 channel likes" },
  { value: 1_000, label: "1K channel likes" },
  { value: 10_000, label: "10K channel likes" },
  { value: 100_000, label: "100K channel likes" },
  { value: 1_000_000, label: "1M channel likes" },
];

function highestReached<T extends { value: number }>(
  thresholds: T[],
  actual: number | null | undefined
): T | undefined {
  if (actual == null || !Number.isFinite(actual)) return undefined;
  const reached = thresholds.filter((threshold) => actual >= threshold.value);
  return reached[reached.length - 1];
}

function compactCount(value: number): string {
  return Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function getShareableMilestones(
  snapshot: ChannelSnapshotDto | null
): ShareableMilestone[] {
  if (!snapshot) return [];

  const milestones: ShareableMilestone[] = [];
  const subscribers = parseSubscriberCount(snapshot.subscriberText);
  const subscriberRank = highestReached(
    SUBSCRIBER_RANKS.slice(1).map((rank) => ({
      value: rank.minSubscribers,
      label: `${rank.thresholdLabel} milestone`,
    })),
    subscribers
  );
  if (subscriberRank && subscribers != null) {
    milestones.push({
      id: `subscribers-${subscriberRank.value}`,
      metric: "subscribers",
      label: subscriberRank.label,
      title: `${compactCount(subscriberRank.value)} subscribers`,
      value: subscribers,
    });
  }

  const channelViews = highestReached(CHANNEL_VIEW_THRESHOLDS, snapshot.channelTotalViews);
  if (channelViews && snapshot.channelTotalViews != null) {
    milestones.push({
      id: `channel-views-${channelViews.value}`,
      metric: "channel_views",
      label: channelViews.label,
      title: `${compactCount(channelViews.value)} channel views`,
      value: snapshot.channelTotalViews,
    });
  }

  const totalLikes = extractChannelLikesCount(snapshot);
  const channelLikes = highestReached(CHANNEL_LIKE_THRESHOLDS, totalLikes);
  if (channelLikes && totalLikes != null) {
    milestones.push({
      id: `channel-likes-${channelLikes.value}`,
      metric: "channel_likes",
      label: channelLikes.label,
      title: `${compactCount(channelLikes.value)} likes`,
      value: totalLikes,
    });
  }

  for (const video of snapshot.videos ?? []) {
    const videoTitle = video.title.trim() || "A video";
    const videoViews = highestReached(VIDEO_VIEW_THRESHOLDS, video.views);
    if (videoViews && video.url) {
      milestones.push({
        id: `video-views-${video.videoId}`,
        metric: "video_views",
        label: `${videoViews.label}: ${videoTitle}`,
        title: `${compactCount(videoViews.value)} views on "${videoTitle}"`,
        value: video.views,
        videoUrl: video.url,
      });
    }

    const uploadLikes = highestReached(SINGLE_LIKE_THRESHOLDS, video.ratingCount);
    if (uploadLikes && video.url) {
      const compactLikes = compactCount(uploadLikes.value);
      const isShort = Boolean(video.shortVideo);
      milestones.push({
        id: `${isShort ? "short-likes" : "video-likes"}-${video.videoId}`,
        metric: isShort ? "short_likes" : "video_likes",
        label: `${compactLikes} ${isShort ? "Short" : "video"} ${uploadLikes.labelSuffix}: ${videoTitle}`,
        title: isShort
          ? `${compactLikes} likes on Short "${videoTitle}"`
          : `${compactLikes} likes on "${videoTitle}"`,
        value: video.ratingCount,
        videoUrl: video.url,
      });
    }
  }

  return milestones;
}

export function buildCelebrationPost(
  snapshot: ChannelSnapshotDto,
  milestone: ShareableMilestone
): string {
  const channelTitle = snapshot.channelTitle.trim() || "our channel";
  const milestoneMessage =
    milestone.metric.startsWith("video_") || milestone.metric.startsWith("short_")
      ? `We're celebrating ${milestone.title} on ${channelTitle}!`
      : `We're celebrating ${channelTitle} reaching ${milestone.title}!`;

  return [
    `🎉 ${milestoneMessage}`,
    "",
    "Thank you for every view, like, and kind comment. Your support means the world and keeps us creating.",
    "What would you like to see next?",
    milestone.videoUrl ?? snapshot.channelUrl,
  ].join("\n");
}
