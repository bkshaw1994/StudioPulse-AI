import type {
  ChannelSnapshotDto,
  ChannelVideoDto,
  InstagramOverviewResponse,
} from "../types/api.ts";

export interface ChannelDiagnosticItem {
  area: string;
  severity: "high" | "medium" | "good";
  finding: string;
  recommendation: string;
  actionHref?: string;
  actionLabel?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function cleanInstagramHandle(username: string | null | undefined): string {
  const cleaned = (username ?? "").trim().replace(/^@+/, "");
  if (!cleaned || cleaned.toLowerCase() === "instagram_creator") {
    return "";
  }
  return cleaned;
}

export function instagramUsesPlayMetrics(
  overview: InstagramOverviewResponse | null | undefined
): boolean {
  if (!overview) return false;
  if ((overview.totalRecentPlays ?? 0) > 0) return true;
  return (overview.recentMedia ?? []).some((item) => (item.playsCount ?? 0) > 0);
}

export function buildInstagramChannelSnapshot(
  overview: InstagramOverviewResponse
): ChannelSnapshotDto {
  const handle = cleanInstagramHandle(overview.username);
  const profileUrl = handle
    ? `https://www.instagram.com/${handle}/`
    : "https://www.instagram.com/";
  const displayTitle =
    overview.profileName?.trim() ||
    (handle ? `@${handle}` : "Instagram Reels");

  const usePlays = instagramUsesPlayMetrics(overview);
  const mediaList = overview.recentMedia ?? [];

  const videos: ChannelVideoDto[] = mediaList.map((item) => {
    const firstLine = (item.caption ?? "").split(/\r?\n/)[0]?.trim() ?? "";
    const isReel =
      item.mediaProductType?.toUpperCase() === "REELS" ||
      item.mediaType?.toUpperCase() === "VIDEO";
    const title = firstLine || (isReel ? "Instagram Reel" : "Instagram Post");
    const likes = item.likeCount ?? 0;
    const comments = item.commentsCount ?? 0;
    const interactions = likes + comments;
    const metricValue = usePlays ? (item.playsCount ?? 0) : interactions;

    return {
      videoId: item.id,
      title,
      url: item.permalink?.trim() || profileUrl,
      thumbnailUrl: item.thumbnailUrl ?? "",
      publishedAt: item.timestamp ?? "",
      views: metricValue,
      ratingAverage: 0,
      ratingCount: interactions,
      descriptionSnippet: item.caption ?? "",
      shortVideo: isReel,
      titleLength: title.length,
      commentsCount: comments,
    };
  });

  const sortedValues = videos.map((v) => v.views).sort((a, b) => a - b);
  const totalMetric = videos.reduce((sum, v) => sum + v.views, 0);
  const averageMetric = videos.length > 0 ? totalMetric / videos.length : 0;
  const medianMetric =
    sortedValues.length === 0
      ? 0
      : sortedValues.length % 2 === 1
      ? sortedValues[(sortedValues.length - 1) / 2]
      : Math.round(
          (sortedValues[sortedValues.length / 2 - 1] +
            sortedValues[sortedValues.length / 2]) /
            2
        );
  const topVideo = videos.reduce<ChannelVideoDto | null>(
    (best, cur) => (!best || cur.views > best.views ? cur : best),
    null
  );

  const sortedDatesMs = videos
    .map((v) => Date.parse(v.publishedAt))
    .filter((ms) => Number.isFinite(ms))
    .sort((a, b) => a - b);

  let avgGapDays = 0;
  if (sortedDatesMs.length >= 2) {
    let totalGap = 0;
    for (let i = 1; i < sortedDatesMs.length; i++) {
      totalGap += Math.max(0, sortedDatesMs[i] - sortedDatesMs[i - 1]);
    }
    avgGapDays = Number(
      (totalGap / (sortedDatesMs.length - 1) / DAY_MS).toFixed(1)
    );
  }

  const reelsCount = videos.filter((v) => v.shortVideo).length;
  const feedCount = videos.length - reelsCount;

  return {
    channelId: overview.igUserId,
    channelTitle: displayTitle,
    channelUrl: profileUrl,
    avatarUrl: overview.profilePictureUrl,
    subscriberText:
      overview.followersCount != null
        ? `${overview.followersCount.toLocaleString()} followers`
        : null,
    channelDescription: overview.note,
    videoCount: videos.length,
    totalViews:
      usePlays && overview.totalRecentPlays > 0
        ? overview.totalRecentPlays
        : totalMetric,
    averageViews: Number(averageMetric.toFixed(1)),
    medianViews: medianMetric,
    maxViews: topVideo?.views ?? 0,
    topVideoTitle: topVideo?.title ?? "—",
    averageDaysBetweenUploads: avgGapDays,
    shortsCount: reelsCount,
    longFormCount: feedCount,
    videos,
    oauthAnalyticsSynced: overview.connected,
    totalLikes: overview.totalRecentLikes ?? 0,
    totalComments: overview.totalRecentComments ?? 0,
  };
}

export function buildInstagramImprovementDiagnostics(
  overview: InstagramOverviewResponse | null | undefined
): ChannelDiagnosticItem[] {
  if (!overview || !overview.connected) {
    return [];
  }

  const snapshot = buildInstagramChannelSnapshot(overview);
  const items: ChannelDiagnosticItem[] = [];
  const videos = snapshot.videos;

  if (videos.length === 0) {
    items.push({
      area: "Recent Reels Catalog Empty",
      severity: "medium",
      finding:
        "No recent Instagram Reels or media items were returned for this account yet.",
      recommendation:
        "Publish your first 9:16 Short directly to Instagram Reels from Shorts Queue or Content Analytics.",
      actionHref: "/shorts-queue",
      actionLabel: "Open Shorts Queue",
    });
    return items;
  }

  const longCaptions = videos.filter((v) => v.titleLength > 50);
  if (longCaptions.length > 0) {
    items.push({
      area: "Reel First-Line Hook Length",
      severity: longCaptions.length >= 4 ? "high" : "medium",
      finding: `${longCaptions.length} of ${videos.length} recent Instagram posts have first-line hooks over 50 characters that truncate before '...more'.`,
      recommendation:
        "Front-load the payoff or curiosity hook within 40-50 characters before adding hashtags and YouTube watch links.",
      actionHref: "/shorts-queue",
      actionLabel: "Tighten Reel Captions",
    });
  } else {
    items.push({
      area: "Reel First-Line Hook Length",
      severity: "good",
      finding:
        "All recent Instagram posts keep their opening line within 50 characters.",
      recommendation:
        "Continue pairing short opening hooks with vertical cover titles and niche hashtags.",
    });
  }

  if (snapshot.shortsCount === 0) {
    items.push({
      area: "Instagram Reels Discovery Ratio",
      severity: "high",
      finding:
        "0 Reels detected in recent posts — Instagram's non-follower discovery engine strongly prioritizes 9:16 Reels.",
      recommendation:
        "Cross-post your ready YouTube Shorts to Instagram Reels with clean captions and watch links.",
      actionHref: "/video-analytics",
      actionLabel: "Cross-Post Shorts in Content Analytics",
    });
  }

  if (snapshot.averageDaysBetweenUploads > 7) {
    items.push({
      area: "Instagram Posting Cadence",
      severity: "medium",
      finding: `Average gap between recent posts is ${snapshot.averageDaysBetweenUploads} days.`,
      recommendation:
        "Aim for 2-4 Reels per week so repeat viewers and Explore distribution stay active.",
    });
  }

  if ((overview.totalReelsPublishedFromStudio ?? 0) === 0) {
    items.push({
      area: "Studio Cross-Posting Workflow",
      severity: "medium",
      finding:
        "0 Reels have been cross-posted from StudioPulse directly yet.",
      recommendation:
        "Send finished 9:16 Shorts straight from Shorts Queue or Content Analytics to save re-uploading manually.",
      actionHref: "/shorts-queue",
      actionLabel: "Publish to Reels from Shorts Queue",
    });
  }

  const totalInteractions =
    (overview.totalRecentLikes ?? 0) + (overview.totalRecentComments ?? 0);
  if (totalInteractions > 0 && overview.totalRecentComments === 0) {
    items.push({
      area: "Comment Conversation Prompts",
      severity: "medium",
      finding: `${overview.totalRecentLikes.toLocaleString()} recent likes collected, but 0 comments across the latest sample.`,
      recommendation:
        "End Reel captions and final frames with a crisp either/or question to double comment velocity.",
    });
  }

  return items;
}
