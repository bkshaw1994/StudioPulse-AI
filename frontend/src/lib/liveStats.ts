import type { ChannelSnapshotDto } from "../types/api";

export interface LiveStatsSummary {
  subscribersDisplay: string;
  viewsCount: number | null;
  viewsDisplay: string;
  likesCount: number | null;
  likesDisplay: string;
  moneyEarnedUsd: number | null;
  moneyEarnedDisplay: string;
  moneySynced: boolean;
  commentsCount: number | null;
  commentsDisplay: string;
}

export interface FormatLikesStats {
  longVideosCount: number;
  shortsCount: number;
  longLikesCount: number | null;
  longLikesDisplay: string;
  avgLongLikesDisplay: string;
  shortLikesCount: number | null;
  shortLikesDisplay: string;
  avgShortLikesDisplay: string;
  topLongVideoLikes: number | null;
  topShortLikes: number | null;
}

/** Breaks down channel likes across Long Videos and Shorts, including averages and top single-upload highs. */
export function computeFormatLikesStats(snapshot: ChannelSnapshotDto | null): FormatLikesStats {
  if (!snapshot) {
    return {
      longVideosCount: 0,
      shortsCount: 0,
      longLikesCount: null,
      longLikesDisplay: "—",
      avgLongLikesDisplay: "—",
      shortLikesCount: null,
      shortLikesDisplay: "—",
      avgShortLikesDisplay: "—",
      topLongVideoLikes: null,
      topShortLikes: null,
    };
  }

  let longVideosCount = 0;
  let shortsCount = 0;
  let longLikesSum = 0;
  let shortLikesSum = 0;
  let topLongVideoLikes: number | null = null;
  let topShortLikes: number | null = null;

  for (const video of snapshot.videos ?? []) {
    const likes = Number.isFinite(video.ratingCount) && video.ratingCount > 0 ? Math.round(video.ratingCount) : 0;
    if (video.shortVideo) {
      shortsCount += 1;
      shortLikesSum += likes;
      topShortLikes = topShortLikes == null ? likes : Math.max(topShortLikes, likes);
    } else {
      longVideosCount += 1;
      longLikesSum += likes;
      topLongVideoLikes = topLongVideoLikes == null ? likes : Math.max(topLongVideoLikes, likes);
    }
  }

  const longLikesCount = longVideosCount > 0 ? longLikesSum : null;
  const shortLikesCount = shortsCount > 0 ? shortLikesSum : null;
  const avgLongLikes = longLikesCount != null ? Math.round(longLikesCount / longVideosCount) : null;
  const avgShortLikes = shortLikesCount != null ? Math.round(shortLikesCount / shortsCount) : null;

  return {
    longVideosCount,
    shortsCount,
    longLikesCount,
    longLikesDisplay: formatLiveCount(longLikesCount),
    avgLongLikesDisplay: formatLiveCount(avgLongLikes),
    shortLikesCount,
    shortLikesDisplay: formatLiveCount(shortLikesCount),
    avgShortLikesDisplay: formatLiveCount(avgShortLikes),
    topLongVideoLikes,
    topShortLikes,
  };
}

/** Computes total channel likes from live snapshot totals and per-video like counts without fabricating zeroes when no metrics exist. */
export function extractChannelLikesCount(snapshot: ChannelSnapshotDto | null): number | null {
  if (!snapshot) return null;
  const videoLikesSum = (snapshot.videos ?? []).reduce(
    (sum, video) =>
      sum + (Number.isFinite(video.ratingCount) && video.ratingCount > 0 ? video.ratingCount : 0),
    0
  );
  const likesCandidate = Math.max(snapshot.totalLikes ?? 0, videoLikesSum);
  const hasLikesData =
    snapshot.totalLikes != null ||
    Boolean(snapshot.oauthAnalyticsSynced) ||
    videoLikesSum > 0 ||
    (snapshot.videos ?? []).length > 0;
  return hasLikesData ? likesCandidate : null;
}

/** Formats a numeric subscriber string ("1500 subscribers") or public label ("1.25K subscribers"), or returns "—" when unavailable. */
export function formatSubscriberDisplay(subscriberText?: string | null): string {
  if (!subscriberText) return "—";
  const cleaned = subscriberText.trim().replace(/\s*subscribers?$/i, "").trim();
  if (!cleaned) return "—";
  if (/^\d+$/.test(cleaned)) {
    return Number(cleaned).toLocaleString("en-US");
  }
  return cleaned;
}

/** Formats an integer metric with comma grouping, or returns "—" when unavailable. */
export function formatLiveCount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value < 0) return "—";
  return Math.round(value).toLocaleString("en-US");
}

/** Formats an actual USD amount cleanly, or returns "—" when revenue is not synced. */
export function formatLiveCurrencyUsd(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount) || amount < 0) return "—";
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Computes the four actual live metric blocks from a channel snapshot without dummy estimates. */
export function computeLiveStatsSummary(snapshot: ChannelSnapshotDto | null): LiveStatsSummary {
  if (!snapshot) {
    return {
      subscribersDisplay: "—",
      viewsCount: null,
      viewsDisplay: "—",
      likesCount: null,
      likesDisplay: "—",
      moneyEarnedUsd: null,
      moneyEarnedDisplay: "—",
      moneySynced: false,
      commentsCount: null,
      commentsDisplay: "—",
    };
  }

  const videoViewsSum = (snapshot.videos ?? []).reduce(
    (sum, video) => sum + (Number.isFinite(video.views) ? video.views : 0),
    0
  );
  const viewsCandidate = Math.max(
    snapshot.channelTotalViews ?? 0,
    snapshot.totalViews ?? 0,
    videoViewsSum
  );
  const hasViewsData =
    (snapshot.channelTotalViews != null && snapshot.channelTotalViews >= 0) ||
    (snapshot.videos ?? []).length > 0 ||
    viewsCandidate > 0;
  const viewsCount = hasViewsData ? viewsCandidate : null;

  const likesCount = extractChannelLikesCount(snapshot);

  const videoCommentsSum = (snapshot.videos ?? []).reduce(
    (sum, video) => sum + (video.commentsCount ?? 0),
    0
  );
  const hasCommentsData =
    snapshot.totalComments != null ||
    Boolean(snapshot.oauthAnalyticsSynced) ||
    videoCommentsSum > 0 ||
    (snapshot.videos ?? []).length > 0;
  const commentsCount = hasCommentsData
    ? Math.max(snapshot.totalComments ?? 0, videoCommentsSum)
    : null;

  const moneySynced = Boolean(snapshot.revenueSynced);
  const moneyEarnedUsd =
    moneySynced && snapshot.estimatedRevenueUsd != null && Number.isFinite(snapshot.estimatedRevenueUsd)
      ? Math.max(0, snapshot.estimatedRevenueUsd)
      : null;

  return {
    subscribersDisplay: formatSubscriberDisplay(snapshot.subscriberText),
    viewsCount,
    viewsDisplay: formatLiveCount(viewsCount),
    likesCount,
    likesDisplay: formatLiveCount(likesCount),
    moneyEarnedUsd,
    moneyEarnedDisplay: moneySynced ? formatLiveCurrencyUsd(moneyEarnedUsd) : "—",
    moneySynced,
    commentsCount,
    commentsDisplay: formatLiveCount(commentsCount),
  };
}
