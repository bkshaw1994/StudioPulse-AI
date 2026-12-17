import type { ChannelSnapshotDto } from "../types/api";

export type StampCategory = "subscribers" | "views" | "uploads";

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
  uploads: number | null;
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
  category: "views" | "uploads";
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

/** Computes YouTube creator rank and unlocked milestone stamps from actual channel snapshot data. */
export function computeCreatorRankSummary(
  snapshot: ChannelSnapshotDto | null
): CreatorProfileRankSummary {
  const subscriberStampsBase = SUBSCRIBER_RANKS.slice(1); // Actual milestone stamps start at 50+ subs
  const emptyTotal = subscriberStampsBase.length + VIEWS_MILESTONES.length + UPLOAD_MILESTONES.length;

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
      ...UPLOAD_MILESTONES.map((m) => ({ ...m, unlocked: false, progressPct: 0 })),
    ];

    return {
      hasLiveMetrics: false,
      subscribers: null,
      views: null,
      uploads: null,
      currentRank: null,
      nextRank: null,
      progressToNextPct: 0,
      remainingSubscribersToNext: null,
      stampedCount: 0,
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
    ...UPLOAD_MILESTONES.map((m) => ({
      ...m,
      unlocked: uploads >= m.threshold,
      progressPct: clampProgressPct(uploads, m.threshold),
    })),
  ];

  const stampedCount = stamps.filter((s) => s.unlocked).length;

  return {
    hasLiveMetrics: true,
    subscribers,
    views,
    uploads,
    currentRank,
    nextRank,
    progressToNextPct,
    remainingSubscribersToNext,
    stampedCount,
    totalStampCount: stamps.length,
    stamps,
  };
}
