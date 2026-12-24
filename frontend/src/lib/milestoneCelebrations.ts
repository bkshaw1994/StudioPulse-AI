import type { ChannelSnapshotDto, InstagramOverviewResponse } from "../types/api";
import { parseSubscriberCount, SUBSCRIBER_RANKS } from "./creatorRank.ts";
import { extractChannelLikesCount } from "./liveStats.ts";

export type CelebrationMetric =
  | "subscribers"
  | "channel_views"
  | "channel_likes"
  | "video_views"
  | "video_likes"
  | "short_likes"
  | "ig_followers"
  | "ig_likes"
  | "ig_plays"
  | "ig_reel_likes";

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

const IG_FOLLOWER_THRESHOLDS = [
  { value: 100, label: "100 Instagram followers" },
  { value: 500, label: "500 Instagram followers" },
  { value: 1_000, label: "1K Instagram followers" },
  { value: 10_000, label: "10K Instagram followers" },
  { value: 100_000, label: "100K Instagram followers" },
];

const IG_LIKE_THRESHOLDS = [
  { value: 50, label: "50 Instagram Reel likes" },
  { value: 250, label: "250 Instagram Reel likes" },
  { value: 1_000, label: "1K Instagram Reel likes" },
  { value: 10_000, label: "10K Instagram Reel likes" },
];

const IG_PLAY_THRESHOLDS = [
  { value: 1_000, label: "1K Instagram Reel plays" },
  { value: 10_000, label: "10K Instagram Reel plays" },
  { value: 100_000, label: "100K Instagram Reel plays" },
  { value: 1_000_000, label: "1M Instagram Reel plays" },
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
  snapshot: ChannelSnapshotDto | null,
  instagramOverview?: InstagramOverviewResponse | null
): ShareableMilestone[] {
  const milestones: ShareableMilestone[] = [];
  if (snapshot) {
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
  }

  if (instagramOverview?.connected) {
    const igFollowers = highestReached(IG_FOLLOWER_THRESHOLDS, instagramOverview.followersCount);
    if (igFollowers && instagramOverview.followersCount != null) {
      milestones.push({
        id: `ig-followers-${igFollowers.value}`,
        metric: "ig_followers",
        label: igFollowers.label,
        title: `${compactCount(igFollowers.value)} Instagram followers`,
        value: instagramOverview.followersCount,
      });
    }

    const igLikes = highestReached(IG_LIKE_THRESHOLDS, instagramOverview.totalRecentLikes);
    if (igLikes) {
      milestones.push({
        id: `ig-likes-${igLikes.value}`,
        metric: "ig_likes",
        label: igLikes.label,
        title: `${compactCount(igLikes.value)} Instagram Reel likes`,
        value: instagramOverview.totalRecentLikes,
      });
    }

    const igPlays = highestReached(IG_PLAY_THRESHOLDS, instagramOverview.totalRecentPlays);
    if (igPlays) {
      milestones.push({
        id: `ig-plays-${igPlays.value}`,
        metric: "ig_plays",
        label: igPlays.label,
        title: `${compactCount(igPlays.value)} Instagram Reel plays`,
        value: instagramOverview.totalRecentPlays,
      });
    }

    for (const media of instagramOverview.recentMedia ?? []) {
      const reelLikes = highestReached(SINGLE_LIKE_THRESHOLDS, media.likeCount);
      if (reelLikes && media.likeCount != null && media.permalink) {
        const snippet = media.caption?.split(/\r?\n/)[0]?.trim() || "an Instagram Reel";
        const labelTitle = snippet.length > 48 ? `${snippet.slice(0, 45)}...` : snippet;
        milestones.push({
          id: `ig-reel-likes-${media.id}`,
          metric: "ig_reel_likes",
          label: `${compactCount(reelLikes.value)} IG Reel likes: ${labelTitle}`,
          title: `${compactCount(reelLikes.value)} likes on Reel "${labelTitle}"`,
          value: media.likeCount,
          videoUrl: media.permalink,
        });
      }
    }
  }

  return milestones;
}

export function buildCelebrationPost(
  snapshot: ChannelSnapshotDto | null,
  milestone: ShareableMilestone,
  instagramOverview?: InstagramOverviewResponse | null
): string {
  const isInstagram = milestone.metric.startsWith("ig_");
  const handle = instagramOverview?.username
    ? `@${instagramOverview.username.replace(/^@/, "")}`
    : "our Instagram";
  const channelTitle = snapshot?.channelTitle?.trim() || "our channel";

  const milestoneMessage = isInstagram
    ? `We're celebrating ${milestone.title} on Instagram (${handle})!`
    : milestone.metric.startsWith("video_") || milestone.metric.startsWith("short_")
    ? `We're celebrating ${milestone.title} on ${channelTitle}!`
    : `We're celebrating ${channelTitle} reaching ${milestone.title}!`;

  const fallbackUrl = isInstagram
    ? instagramOverview?.username
      ? `https://www.instagram.com/${instagramOverview.username.replace(/^@/, "")}/`
      : "https://www.instagram.com/"
    : snapshot?.channelUrl ?? "https://www.youtube.com";

  return [
    `🎉 ${milestoneMessage}`,
    "",
    "Thank you for every view, like, and kind comment. Your support means the world and keeps us creating.",
    "What would you like to see next?",
    milestone.videoUrl ?? fallbackUrl,
  ].join("\n");
}
