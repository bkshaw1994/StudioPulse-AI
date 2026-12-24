import type { ChannelSnapshotDto, InstagramOverviewResponse } from "../types/api";
import { computeFormatLikesStats, extractChannelLikesCount } from "./liveStats.ts";

export type StampCategory =
  | "subscribers"
  | "views"
  | "likes"
  | "video_likes"
  | "short_likes"
  | "uploads"
  | "ig_followers"
  | "ig_reels"
  | "ig_likes"
  | "ig_plays";

export type StampTierTone =
  | "muted"
  | "emerald"
  | "pulse"
  | "accent"
  | "amber"
  | "rose";

export interface MilestoneStamp {
  id: string;
  category: StampCategory;
  rankTitle: string;
  stampLabel: string;
  threshold: number;
  thresholdLabel: string;
  tone: StampTierTone;
  unlocked: boolean;
  progressPct: number;
}

export interface RankTierDefinition {
  id: string;
  rankTitle: string;
  stampLabel: string;
  minSubscribers: number;
  thresholdLabel: string;
  tone: StampTierTone;
}

export interface CreatorProfileRankSummary {
  hasLiveMetrics: boolean;
  subscribers: number | null;
  views: number | null;
  likes: number | null;
  topLongVideoLikes: number | null;
  topShortLikes: number | null;
  uploads: number | null;
  instagramFollowers?: number | null;
  instagramReelsCount?: number | null;
  instagramLikes?: number | null;
  instagramPlays?: number | null;
  currentRank: RankTierDefinition | null;
  nextRank: RankTierDefinition | null;
  progressToNextPct: number;
  remainingSubscribersToNext: number | null;
  stampedCount: number;
  totalStampCount: number;
  stamps: MilestoneStamp[];
}

export const SUBSCRIBER_RANKS: RankTierDefinition[] = [
  {
    id: "sub-0",
    rankTitle: "Newcomer",
    stampLabel: "LAUNCHED",
    minSubscribers: 0,
    thresholdLabel: "Channel Connected",
    tone: "muted",
  },
  {
    id: "sub-50",
    rankTitle: "Spark",
    stampLabel: "50 SUBS",
    minSubscribers: 50,
    thresholdLabel: "50 subscribers",
    tone: "emerald",
  },
  {
    id: "sub-100",
    rankTitle: "Centurion",
    stampLabel: "100 SUBS",
    minSubscribers: 100,
    thresholdLabel: "100 subscribers",
    tone: "emerald",
  },
  {
    id: "sub-500",
    rankTitle: "Rising Creator",
    stampLabel: "500 SUBS",
    minSubscribers: 500,
    thresholdLabel: "500 subscribers",
    tone: "pulse",
  },
  {
    id: "sub-1k",
    rankTitle: "Partner Eligible",
    stampLabel: "1K SUBS",
    minSubscribers: 1_000,
    thresholdLabel: "1,000 subscribers",
    tone: "pulse",
  },
  {
    id: "sub-10k",
    rankTitle: "Established",
    stampLabel: "10K SUBS",
    minSubscribers: 10_000,
    thresholdLabel: "10,000 subscribers",
    tone: "accent",
  },
  {
    id: "sub-100k",
    rankTitle: "Silver Creator",
    stampLabel: "SILVER 100K",
    minSubscribers: 100_000,
    thresholdLabel: "100K subscribers",
    tone: "accent",
  },
  {
    id: "sub-1m",
    rankTitle: "Gold Creator",
    stampLabel: "GOLD 1M",
    minSubscribers: 1_000_000,
    thresholdLabel: "1M subscribers",
    tone: "amber",
  },
  {
    id: "sub-10m",
    rankTitle: "Diamond Creator",
    stampLabel: "DIAMOND 10M",
    minSubscribers: 10_000_000,
    thresholdLabel: "10M subscribers",
    tone: "pulse",
  },
  {
    id: "sub-50m",
    rankTitle: "Ruby Icon",
    stampLabel: "RUBY 50M",
    minSubscribers: 50_000_000,
    thresholdLabel: "50M subscribers",
    tone: "rose",
  },
  {
    id: "sub-100m",
    rankTitle: "Red Diamond",
    stampLabel: "100M LEGEND",
    minSubscribers: 100_000_000,
    thresholdLabel: "100M subscribers",
    tone: "rose",
  },
];

interface SecondaryMilestoneDef {
  id: string;
  category:
    | "views"
    | "likes"
    | "video_likes"
    | "short_likes"
    | "uploads"
    | "ig_followers"
    | "ig_reels"
    | "ig_likes"
    | "ig_plays";
  rankTitle: string;
  stampLabel: string;
  threshold: number;
  thresholdLabel: string;
  tone: StampTierTone;
}

const VIEWS_MILESTONES: SecondaryMilestoneDef[] = [
  {
    id: "views-1k",
    category: "views",
    rankTitle: "First Thousand",
    stampLabel: "1K VIEWS",
    threshold: 1_000,
    thresholdLabel: "1,000 views",
    tone: "emerald",
  },
  {
    id: "views-10k",
    category: "views",
    rankTitle: "Momentum Builder",
    stampLabel: "10K VIEWS",
    threshold: 10_000,
    thresholdLabel: "10,000 views",
    tone: "pulse",
  },
  {
    id: "views-100k",
    category: "views",
    rankTitle: "Breakout Channel",
    stampLabel: "100K VIEWS",
    threshold: 100_000,
    thresholdLabel: "100K views",
    tone: "accent",
  },
  {
    id: "views-1m",
    category: "views",
    rankTitle: "Million View Club",
    stampLabel: "1M VIEWS",
    threshold: 1_000_000,
    thresholdLabel: "1M views",
    tone: "amber",
  },
  {
    id: "views-10m",
    category: "views",
    rankTitle: "Viral Powerhouse",
    stampLabel: "10M VIEWS",
    threshold: 10_000_000,
    thresholdLabel: "10M views",
    tone: "rose",
  },
];

const LIKES_MILESTONES: SecondaryMilestoneDef[] = [
  {
    id: "likes-100",
    category: "likes",
    rankTitle: "First Hundred",
    stampLabel: "100 LIKES",
    threshold: 100,
    thresholdLabel: "100 likes",
    tone: "rose",
  },
  {
    id: "likes-500",
    category: "likes",
    rankTitle: "Crowd Favorite",
    stampLabel: "500 LIKES",
    threshold: 500,
    thresholdLabel: "500 likes",
    tone: "emerald",
  },
  {
    id: "likes-1k",
    category: "likes",
    rankTitle: "Appreciated Voice",
    stampLabel: "1K LIKES",
    threshold: 1_000,
    thresholdLabel: "1,000 likes",
    tone: "pulse",
  },
  {
    id: "likes-10k",
    category: "likes",
    rankTitle: "Beloved Creator",
    stampLabel: "10K LIKES",
    threshold: 10_000,
    thresholdLabel: "10K likes",
    tone: "accent",
  },
  {
    id: "likes-100k",
    category: "likes",
    rankTitle: "Fan Phenomenon",
    stampLabel: "100K LIKES",
    threshold: 100_000,
    thresholdLabel: "100K likes",
    tone: "amber",
  },
  {
    id: "likes-1m",
    category: "likes",
    rankTitle: "Heart Magnet",
    stampLabel: "1M LIKES",
    threshold: 1_000_000,
    thresholdLabel: "1M likes",
    tone: "rose",
  },
];

function buildSingleUploadLikeMilestones(
  category: "video_likes" | "short_likes",
  noun: "video" | "Short"
): SecondaryMilestoneDef[] {
  const prefix = category === "video_likes" ? "video-likes" : "short-likes";
  const badgePrefix = noun === "video" ? "VIDEO" : "SHORT";
  return [
    {
      id: `${prefix}-25`,
      category,
      rankTitle: "Warm Reception",
      stampLabel: `25 ${badgePrefix} LIKES`,
      threshold: 25,
      thresholdLabel: `25 likes on a ${noun}`,
      tone: "emerald",
    },
    {
      id: `${prefix}-50`,
      category,
      rankTitle: "Viewer Favorite",
      stampLabel: `50 ${badgePrefix} LIKES`,
      threshold: 50,
      thresholdLabel: `50 likes on a ${noun}`,
      tone: "emerald",
    },
    {
      id: `${prefix}-100`,
      category,
      rankTitle: "Centurion Hit",
      stampLabel: `100 ${badgePrefix} LIKES`,
      threshold: 100,
      thresholdLabel: `100 likes on a ${noun}`,
      tone: "pulse",
    },
    {
      id: `${prefix}-500`,
      category,
      rankTitle: "Standout Release",
      stampLabel: `500 ${badgePrefix} LIKES`,
      threshold: 500,
      thresholdLabel: `500 likes on a ${noun}`,
      tone: "accent",
    },
    {
      id: `${prefix}-1k`,
      category,
      rankTitle: "Viral Engagement",
      stampLabel: `1K ${badgePrefix} LIKES`,
      threshold: 1_000,
      thresholdLabel: `1K likes on a ${noun}`,
      tone: "amber",
    },
    {
      id: `${prefix}-10k`,
      category,
      rankTitle: "Fan Classic",
      stampLabel: `10K ${badgePrefix} LIKES`,
      threshold: 10_000,
      thresholdLabel: `10K likes on a ${noun}`,
      tone: "rose",
    },
  ];
}

const VIDEO_LIKE_MILESTONES = buildSingleUploadLikeMilestones("video_likes", "video");
const SHORT_LIKE_MILESTONES = buildSingleUploadLikeMilestones("short_likes", "Short");

const UPLOAD_MILESTONES: SecondaryMilestoneDef[] = [
  {
    id: "uploads-1",
    category: "uploads",
    rankTitle: "First Publish",
    stampLabel: "1 VIDEO",
    threshold: 1,
    thresholdLabel: "1 upload",
    tone: "emerald",
  },
  {
    id: "uploads-10",
    category: "uploads",
    rankTitle: "Consistent Voice",
    stampLabel: "10 VIDEOS",
    threshold: 10,
    thresholdLabel: "10 uploads",
    tone: "pulse",
  },
  {
    id: "uploads-25",
    category: "uploads",
    rankTitle: "Studio Veteran",
    stampLabel: "25 VIDEOS",
    threshold: 25,
    thresholdLabel: "25 uploads",
    tone: "accent",
  },
  {
    id: "uploads-50",
    category: "uploads",
    rankTitle: "Catalog Architect",
    stampLabel: "50 VIDEOS",
    threshold: 50,
    thresholdLabel: "50 uploads",
    tone: "amber",
  },
];

const IG_FOLLOWERS_MILESTONES: SecondaryMilestoneDef[] = [
  { id: "ig-followers-1", category: "ig_followers", rankTitle: "IG Creator Connected", stampLabel: "IG LINKED", threshold: 0, thresholdLabel: "Instagram connected", tone: "muted" },
  { id: "ig-followers-100", category: "ig_followers", rankTitle: "Reels Starter", stampLabel: "100 IG", threshold: 100, thresholdLabel: "100 IG followers", tone: "emerald" },
  { id: "ig-followers-500", category: "ig_followers", rankTitle: "Reels Rising", stampLabel: "500 IG", threshold: 500, thresholdLabel: "500 IG followers", tone: "pulse" },
  { id: "ig-followers-1k", category: "ig_followers", rankTitle: "Reels Creator", stampLabel: "1K IG", threshold: 1_000, thresholdLabel: "1K IG followers", tone: "accent" },
  { id: "ig-followers-10k", category: "ig_followers", rankTitle: "Reels Magnet", stampLabel: "10K IG", threshold: 10_000, thresholdLabel: "10K IG followers", tone: "amber" },
  { id: "ig-followers-100k", category: "ig_followers", rankTitle: "Instagram Star", stampLabel: "100K IG", threshold: 100_000, thresholdLabel: "100K IG followers", tone: "rose" },
];

const IG_REELS_MILESTONES: SecondaryMilestoneDef[] = [
  { id: "ig-reels-1", category: "ig_reels", rankTitle: "First Reel Shipped", stampLabel: "1 REEL", threshold: 1, thresholdLabel: "1 IG Reel/post", tone: "emerald" },
  { id: "ig-reels-10", category: "ig_reels", rankTitle: "Reels Cadence", stampLabel: "10 REELS", threshold: 10, thresholdLabel: "10 IG Reels/posts", tone: "pulse" },
  { id: "ig-reels-25", category: "ig_reels", rankTitle: "Reels Regular", stampLabel: "25 REELS", threshold: 25, thresholdLabel: "25 IG Reels/posts", tone: "accent" },
  { id: "ig-reels-50", category: "ig_reels", rankTitle: "Reels Machine", stampLabel: "50 REELS", threshold: 50, thresholdLabel: "50 IG Reels/posts", tone: "amber" },
];

const IG_LIKES_MILESTONES: SecondaryMilestoneDef[] = [
  { id: "ig-likes-50", category: "ig_likes", rankTitle: "Hearted Reel", stampLabel: "50 IG LIKES", threshold: 50, thresholdLabel: "50 IG likes", tone: "emerald" },
  { id: "ig-likes-250", category: "ig_likes", rankTitle: "Liked Creator", stampLabel: "250 IG LIKES", threshold: 250, thresholdLabel: "250 IG likes", tone: "pulse" },
  { id: "ig-likes-1k", category: "ig_likes", rankTitle: "1K Hearts", stampLabel: "1K IG LIKES", threshold: 1_000, thresholdLabel: "1K IG likes", tone: "accent" },
  { id: "ig-likes-10k", category: "ig_likes", rankTitle: "10K Hearts", stampLabel: "10K IG LIKES", threshold: 10_000, thresholdLabel: "10K IG likes", tone: "amber" },
];

const IG_PLAYS_MILESTONES: SecondaryMilestoneDef[] = [
  { id: "ig-plays-1k", category: "ig_plays", rankTitle: "Reels Feed Entry", stampLabel: "1K PLAYS", threshold: 1_000, thresholdLabel: "1K IG plays", tone: "emerald" },
  { id: "ig-plays-10k", category: "ig_plays", rankTitle: "Explore Momentum", stampLabel: "10K PLAYS", threshold: 10_000, thresholdLabel: "10K IG plays", tone: "pulse" },
  { id: "ig-plays-100k", category: "ig_plays", rankTitle: "Viral Reel Wave", stampLabel: "100K PLAYS", threshold: 100_000, thresholdLabel: "100K IG plays", tone: "accent" },
  { id: "ig-plays-1m", category: "ig_plays", rankTitle: "1M Reel Break", stampLabel: "1M PLAYS", threshold: 1_000_000, thresholdLabel: "1M IG plays", tone: "rose" },
];

/** Parses YouTube subscriber strings ("42 subscribers", "1.25K subscribers", "10.3M subscribers") into a whole number, or null if missing. */
export function parseSubscriberCount(subscriberText?: string | null): number | null {
  if (!subscriberText) return null;
  const cleaned = subscriberText
    .trim()
    .replace(/\s*subscribers?$/i, "")
    .replace(/,/g, "")
    .trim()
    .toUpperCase();
  if (!cleaned) return null;

  let multiplier = 1;
  let numericPart = cleaned;
  if (cleaned.endsWith("K")) {
    multiplier = 1_000;
    numericPart = cleaned.slice(0, -1).trim();
  } else if (cleaned.endsWith("M")) {
    multiplier = 1_000_000;
    numericPart = cleaned.slice(0, -1).trim();
  } else if (cleaned.endsWith("B")) {
    multiplier = 1_000_000_000;
    numericPart = cleaned.slice(0, -1).trim();
  }

  if (!/^\d+(?:\.\d+)?$/.test(numericPart)) {
    return null;
  }
  const value = Number(numericPart) * multiplier;
  return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
}

function clampProgressPct(actual: number | null, threshold: number): number {
  if (actual == null) return 0;
  if (threshold <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((actual / threshold) * 100)));
}

function buildInstagramStamps(instagramOverview?: InstagramOverviewResponse | null): {
  stamps: MilestoneStamp[];
  followers: number | null;
  reelsCount: number | null;
  likes: number | null;
  plays: number | null;
} {
  if (!instagramOverview) {
    return { stamps: [], followers: null, reelsCount: null, likes: null, plays: null };
  }
  const connected = Boolean(instagramOverview.connected);
  const followers = connected ? instagramOverview.followersCount ?? null : null;
  const reelsCount = connected
    ? Math.max(
        instagramOverview.mediaCount ?? 0,
        instagramOverview.recentMedia?.length ?? 0,
        instagramOverview.totalReelsPublishedFromStudio ?? 0
      )
    : null;
  const likes = connected ? instagramOverview.totalRecentLikes ?? 0 : null;
  const plays = connected && (instagramOverview.totalRecentPlays ?? 0) > 0
    ? instagramOverview.totalRecentPlays
    : null;

  const igStamps: MilestoneStamp[] = [
    ...IG_FOLLOWERS_MILESTONES.map((m) => ({
      ...m,
      unlocked: connected && (m.threshold === 0 || (followers != null && followers >= m.threshold)),
      progressPct: !connected
        ? 0
        : m.threshold === 0
        ? 100
        : clampProgressPct(followers, m.threshold),
    })),
    ...IG_REELS_MILESTONES.map((m) => ({
      ...m,
      unlocked: connected && reelsCount != null && reelsCount >= m.threshold,
      progressPct: connected ? clampProgressPct(reelsCount, m.threshold) : 0,
    })),
    ...IG_LIKES_MILESTONES.map((m) => ({
      ...m,
      unlocked: connected && likes != null && likes >= m.threshold,
      progressPct: connected ? clampProgressPct(likes, m.threshold) : 0,
    })),
    ...IG_PLAYS_MILESTONES.map((m) => ({
      ...m,
      unlocked: connected && plays != null && plays >= m.threshold,
      progressPct: connected ? clampProgressPct(plays, m.threshold) : 0,
    })),
  ];

  return { stamps: igStamps, followers, reelsCount, likes, plays };
}

/** Computes creator rank and unlocked milestone stamps from live YouTube and optional Instagram data. */
export function computeCreatorRankSummary(
  snapshot: ChannelSnapshotDto | null,
  instagramOverview?: InstagramOverviewResponse | null
): CreatorProfileRankSummary {
  const igData = buildInstagramStamps(instagramOverview);
  const subscriberStampsBase = SUBSCRIBER_RANKS.slice(1); // Actual milestone stamps start at 50+ subs
  const emptyTotal =
    subscriberStampsBase.length +
    VIEWS_MILESTONES.length +
    LIKES_MILESTONES.length +
    VIDEO_LIKE_MILESTONES.length +
    SHORT_LIKE_MILESTONES.length +
    UPLOAD_MILESTONES.length +
    igData.stamps.length;

  if (!snapshot) {
    const emptyStamps: MilestoneStamp[] = [
      ...subscriberStampsBase.map((tier) => ({
        id: tier.id,
        category: "subscribers" as const,
        rankTitle: tier.rankTitle,
        stampLabel: tier.stampLabel,
        threshold: tier.minSubscribers,
        thresholdLabel: tier.thresholdLabel,
        tone: tier.tone,
        unlocked: false,
        progressPct: 0,
      })),
      ...VIEWS_MILESTONES.map((m) => ({ ...m, unlocked: false, progressPct: 0 })),
      ...LIKES_MILESTONES.map((m) => ({ ...m, unlocked: false, progressPct: 0 })),
      ...VIDEO_LIKE_MILESTONES.map((m) => ({ ...m, unlocked: false, progressPct: 0 })),
      ...SHORT_LIKE_MILESTONES.map((m) => ({ ...m, unlocked: false, progressPct: 0 })),
      ...UPLOAD_MILESTONES.map((m) => ({ ...m, unlocked: false, progressPct: 0 })),
      ...igData.stamps,
    ];
    const stampedCount = emptyStamps.filter((s) => s.unlocked).length;

    return {
      hasLiveMetrics: Boolean(instagramOverview?.connected),
      subscribers: null,
      views: null,
      likes: null,
      topLongVideoLikes: null,
      topShortLikes: null,
      uploads: null,
      instagramFollowers: igData.followers,
      instagramReelsCount: igData.reelsCount,
      instagramLikes: igData.likes,
      instagramPlays: igData.plays,
      currentRank: null,
      nextRank: null,
      progressToNextPct: 0,
      remainingSubscribersToNext: null,
      stampedCount,
      totalStampCount: emptyTotal,
      stamps: emptyStamps,
    };
  }

  const subscribers = parseSubscriberCount(snapshot.subscriberText);
  const videoViewsSum = (snapshot.videos ?? []).reduce(
    (sum, v) => sum + (Number.isFinite(v.views) ? v.views : 0),
    0
  );
  const viewsCandidate = Math.max(
    snapshot.channelTotalViews ?? 0,
    snapshot.totalViews ?? 0,
    videoViewsSum
  );
  const views =
    snapshot.channelTotalViews != null || (snapshot.videos ?? []).length > 0 || viewsCandidate > 0
      ? viewsCandidate
      : null;
  const likes = extractChannelLikesCount(snapshot);
  const formatLikes = computeFormatLikesStats(snapshot);
  const topLongVideoLikes = formatLikes.topLongVideoLikes;
  const topShortLikes = formatLikes.topShortLikes;
  const uploads = Math.max(snapshot.videoCount ?? 0, (snapshot.videos ?? []).length);

  let currentRank: RankTierDefinition | null = null;
  let nextRank: RankTierDefinition | null = null;
  if (subscribers != null) {
    let currentIdx = 0;
    for (let i = 0; i < SUBSCRIBER_RANKS.length; i += 1) {
      if (subscribers >= SUBSCRIBER_RANKS[i].minSubscribers) {
        currentIdx = i;
      }
    }
    currentRank = SUBSCRIBER_RANKS[currentIdx];
    nextRank = currentIdx + 1 < SUBSCRIBER_RANKS.length ? SUBSCRIBER_RANKS[currentIdx + 1] : null;
  }

  let progressToNextPct = 0;
  let remainingSubscribersToNext: number | null = null;
  if (subscribers != null && currentRank) {
    if (!nextRank) {
      progressToNextPct = 100;
      remainingSubscribersToNext = 0;
    } else {
      const span = Math.max(1, nextRank.minSubscribers - currentRank.minSubscribers);
      const gained = Math.max(0, subscribers - currentRank.minSubscribers);
      progressToNextPct = Math.min(100, Math.round((gained / span) * 100));
      remainingSubscribersToNext = Math.max(0, nextRank.minSubscribers - subscribers);
    }
  }

  const stamps: MilestoneStamp[] = [
    ...subscriberStampsBase.map((tier) => ({
      id: tier.id,
      category: "subscribers" as const,
      rankTitle: tier.rankTitle,
      stampLabel: tier.stampLabel,
      threshold: tier.minSubscribers,
      thresholdLabel: tier.thresholdLabel,
      tone: tier.tone,
      unlocked: subscribers != null && subscribers >= tier.minSubscribers,
      progressPct: clampProgressPct(subscribers, tier.minSubscribers),
    })),
    ...VIEWS_MILESTONES.map((m) => ({
      ...m,
      unlocked: views != null && views >= m.threshold,
      progressPct: clampProgressPct(views, m.threshold),
    })),
    ...LIKES_MILESTONES.map((m) => ({
      ...m,
      unlocked: likes != null && likes >= m.threshold,
      progressPct: clampProgressPct(likes, m.threshold),
    })),
    ...VIDEO_LIKE_MILESTONES.map((m) => ({
      ...m,
      unlocked: topLongVideoLikes != null && topLongVideoLikes >= m.threshold,
      progressPct: clampProgressPct(topLongVideoLikes, m.threshold),
    })),
    ...SHORT_LIKE_MILESTONES.map((m) => ({
      ...m,
      unlocked: topShortLikes != null && topShortLikes >= m.threshold,
      progressPct: clampProgressPct(topShortLikes, m.threshold),
    })),
    ...UPLOAD_MILESTONES.map((m) => ({
      ...m,
      unlocked: uploads >= m.threshold,
      progressPct: clampProgressPct(uploads, m.threshold),
    })),
    ...igData.stamps,
  ];

  const stampedCount = stamps.filter((s) => s.unlocked).length;

  return {
    hasLiveMetrics: true,
    subscribers,
    views,
    likes,
    topLongVideoLikes,
    topShortLikes,
    uploads,
    instagramFollowers: igData.followers,
    instagramReelsCount: igData.reelsCount,
    instagramLikes: igData.likes,
    instagramPlays: igData.plays,
    currentRank,
    nextRank,
    progressToNextPct,
    remainingSubscribersToNext,
    stampedCount,
    totalStampCount: stamps.length,
    stamps,
  };
}
