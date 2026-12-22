import type { ChannelVideoDto } from "../types/api";
import {
  analyzeUploadSchedule,
  type FormatScheduleRecommendation,
} from "./uploadSchedule.ts";

export interface LiveBroadcastsSummary {
  totalBroadcasts: number;
  liveNowCount: number;
  upcomingCount: number;
  completedCount: number;
  totalViews: number;
  avgViews: number;
  totalLikes: number;
  totalComments: number;
  avgDurationSeconds: number;
  topBroadcast: ChannelVideoDto | null;
}

export type LiveSessionSourceBasis =
  | "past_broadcasts"
  | "channel_audience"
  | "benchmark_fallback";

export interface BestLiveSessionRecommendation {
  timeZone: string;
  basedOn: LiveSessionSourceBasis;
  broadcastSampleSize: number;
  recommendation: FormatScheduleRecommendation;
}

/** Returns true when a channel video originated from or carries YouTube live broadcast metadata. */
export function isBroadcastVideo(video: ChannelVideoDto): boolean {
  const status = (video.liveBroadcastStatus ?? "").toLowerCase();
  return Boolean(
    video.liveBroadcast ||
      video.actualStartTime ||
      video.scheduledStartTime ||
      video.actualEndTime ||
      status === "live" ||
      status === "upcoming" ||
      status === "completed"
  );
}

/** Resolves the effective broadcast timestamp (actual start, scheduled start, or publish time). */
export function getBroadcastStartIso(video: ChannelVideoDto): string {
  return video.actualStartTime || video.scheduledStartTime || video.publishedAt || "";
}

/** Resolves broadcast duration in seconds from start/end timestamps or metadata durationSeconds. */
export function getBroadcastDurationSeconds(video: ChannelVideoDto): number {
  const startMs = video.actualStartTime ? Date.parse(video.actualStartTime) : Number.NaN;
  const endMs = video.actualEndTime ? Date.parse(video.actualEndTime) : Number.NaN;
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
    return Math.round((endMs - startMs) / 1000);
  }
  return Math.max(0, Math.round(video.durationSeconds ?? 0));
}

/** Formats broadcast duration cleanly as "1h 15m", "42m 10s", or "—". */
export function formatBroadcastDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "—";
  const rounded = Math.round(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  if (mins > 0) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  return `${secs}s`;
}

/** Filters channel snapshot videos down to broadcasted/live stream videos, sorted newest first. */
export function extractBroadcastVideos(videos: ChannelVideoDto[]): ChannelVideoDto[] {
  return videos
    .filter(isBroadcastVideo)
    .sort((a, b) => getBroadcastStartIso(b).localeCompare(getBroadcastStartIso(a)));
}

/** Computes summary totals and averages across all broadcasted videos. */
export function summarizeLiveBroadcasts(videos: ChannelVideoDto[]): LiveBroadcastsSummary {
  const broadcasts = extractBroadcastVideos(videos);
  if (broadcasts.length === 0) {
    return {
      totalBroadcasts: 0,
      liveNowCount: 0,
      upcomingCount: 0,
      completedCount: 0,
      totalViews: 0,
      avgViews: 0,
      totalLikes: 0,
      totalComments: 0,
      avgDurationSeconds: 0,
      topBroadcast: null,
    };
  }

  let liveNowCount = 0;
  let upcomingCount = 0;
  let completedCount = 0;
  let totalViews = 0;
  let totalLikes = 0;
  let totalComments = 0;
  let durationSum = 0;
  let durationCount = 0;
  let topBroadcast: ChannelVideoDto = broadcasts[0];

  for (const item of broadcasts) {
    const status = (item.liveBroadcastStatus ?? "").toLowerCase();
    if (status === "live") {
      liveNowCount += 1;
    } else if (status === "upcoming") {
      upcomingCount += 1;
    } else {
      completedCount += 1;
    }
    totalViews += Math.max(0, item.views ?? 0);
    totalLikes += Math.max(0, item.ratingCount ?? 0);
    totalComments += Math.max(0, item.commentsCount ?? 0);
    const dur = getBroadcastDurationSeconds(item);
    if (dur > 0) {
      durationSum += dur;
      durationCount += 1;
    }
    if ((item.views ?? 0) > (topBroadcast.views ?? 0)) {
      topBroadcast = item;
    }
  }

  return {
    totalBroadcasts: broadcasts.length,
    liveNowCount,
    upcomingCount,
    completedCount,
    totalViews,
    avgViews: Math.round(totalViews / broadcasts.length),
    totalLikes,
    totalComments,
    avgDurationSeconds: durationCount > 0 ? Math.round(durationSum / durationCount) : 0,
    topBroadcast,
  };
}

/** Recommends the best day & time window to host a YouTube Live session. */
export function recommendBestLiveSessionTime(
  videos: ChannelVideoDto[],
  options?: { timeZone?: string; now?: Date }
): BestLiveSessionRecommendation {
  const broadcasts = extractBroadcastVideos(videos).map((b) => ({
    ...b,
    publishedAt: getBroadcastStartIso(b),
  }));

  if (broadcasts.length > 0) {
    const streamSchedule = analyzeUploadSchedule(broadcasts, options);
    if (streamSchedule.overall.sampleSize > 0) {
      return {
        timeZone: streamSchedule.timeZone,
        basedOn: "past_broadcasts",
        broadcastSampleSize: streamSchedule.overall.sampleSize,
        recommendation: streamSchedule.overall,
      };
    }
  }

  const channelSchedule = analyzeUploadSchedule(videos, options);
  const hasChannelSignal = channelSchedule.overall.sampleSize > 0;
  const bestAudienceAvg =
    channelSchedule.overall.dayStats.find((d) => d.isBest)?.avgViews ?? 0;
  return {
    timeZone: channelSchedule.timeZone,
    basedOn: hasChannelSignal ? "channel_audience" : "benchmark_fallback",
    broadcastSampleSize: 0,
    recommendation: hasChannelSignal
      ? {
          ...channelSchedule.overall,
          rationale: `No past live broadcast timestamps were found yet, so this recommends your channel's strongest audience activity window (${channelSchedule.overall.bestDayName} around ${channelSchedule.overall.bestTimeFormatted}, averaging ${bestAudienceAvg.toLocaleString("en-US")} views across ${channelSchedule.overall.sampleSize} uploads).`,
        }
      : {
          ...channelSchedule.overall,
          rationale:
            "No dated broadcasts or uploads are available yet — recommending Friday Evening Prime (6:00 PM) when live viewer availability peaks.",
        },
  };
}
