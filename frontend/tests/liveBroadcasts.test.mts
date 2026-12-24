import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractBroadcastVideos,
  formatBroadcastDuration,
  getBroadcastDurationSeconds,
  getBroadcastStartIso,
  isBroadcastVideo,
  recommendBestLiveSessionTime,
  summarizeLiveBroadcasts,
} from "../src/lib/liveBroadcasts.ts";
import type { ChannelVideoDto } from "../src/types/api.ts";

function makeVideo(overrides: Partial<ChannelVideoDto> = {}): ChannelVideoDto {
  return {
    videoId: "vid-1",
    title: "Regular Upload",
    url: "https://www.youtube.com/watch?v=vid-1",
    thumbnailUrl: "",
    publishedAt: "2026-12-01T18:00:00Z",
    views: 500,
    ratingAverage: 0,
    ratingCount: 25,
    descriptionSnippet: "Regular upload",
    shortVideo: false,
    titleLength: 14,
    durationSeconds: 600,
    commentsCount: 5,
    ...overrides,
  };
}

describe("liveBroadcasts helpers", () => {
  it("identifies broadcast videos, computes durations, and summarizes stream KPIs", () => {
    const regular = makeVideo();
    const liveStream = makeVideo({
      videoId: "live-now",
      title: "Boss Rush Stream",
      url: "https://www.youtube.com/watch?v=live-now",
      publishedAt: "2026-12-20T14:00:00Z",
      actualStartTime: "2026-12-20T14:05:00Z",
      liveBroadcast: true,
      liveBroadcastStatus: "live",
      concurrentViewers: 84,
      views: 1800,
      ratingCount: 140,
      commentsCount: 32,
      durationSeconds: 0,
    });
    const completedStream = makeVideo({
      videoId: "past-stream",
      title: "Q&A Session",
      publishedAt: "2026-12-13T14:00:00Z",
      actualStartTime: "2026-12-13T14:00:00Z",
      actualEndTime: "2026-12-13T15:15:00Z",
      liveBroadcast: true,
      liveBroadcastStatus: "completed",
      views: 3200,
      ratingCount: 210,
      commentsCount: 45,
      durationSeconds: 4500,
    });
    const upcomingStream = makeVideo({
      videoId: "upcoming-stream",
      title: "Next Week AMA",
      publishedAt: "2026-12-28T16:00:00Z",
      scheduledStartTime: "2026-12-28T16:00:00Z",
      liveBroadcast: true,
      liveBroadcastStatus: "upcoming",
      views: 0,
      ratingCount: 12,
      commentsCount: 2,
      durationSeconds: 0,
    });

    assert.equal(isBroadcastVideo(regular), false);
    assert.equal(isBroadcastVideo(liveStream), true);
    assert.equal(getBroadcastStartIso(liveStream), "2026-12-20T14:05:00Z");
    assert.equal(getBroadcastDurationSeconds(completedStream), 4500);
    assert.equal(formatBroadcastDuration(4500), "1h 15m");
    assert.equal(formatBroadcastDuration(125), "2m 5s");
    assert.equal(formatBroadcastDuration(45), "45s");
    assert.equal(formatBroadcastDuration(0), "—");

    const catalog = [regular, completedStream, liveStream, upcomingStream];
    const broadcasts = extractBroadcastVideos(catalog);
    assert.deepEqual(
      broadcasts.map((b) => b.videoId),
      ["upcoming-stream", "live-now", "past-stream"]
    );

    const summary = summarizeLiveBroadcasts(catalog);
    assert.equal(summary.totalBroadcasts, 3);
    assert.equal(summary.liveNowCount, 1);
    assert.equal(summary.upcomingCount, 1);
    assert.equal(summary.completedCount, 1);
    assert.equal(summary.totalViews, 5000);
    assert.equal(summary.avgViews, 1667);
    assert.equal(summary.totalLikes, 362);
    assert.equal(summary.totalComments, 79);
    assert.equal(summary.avgDurationSeconds, 4500);
    assert.equal(summary.topBroadcast?.videoId, "past-stream");

    assert.equal(summarizeLiveBroadcasts([regular]).totalBroadcasts, 0);
  });

  it("recommends best live session slot from past broadcasts or falls back cleanly", () => {
    const sundayStream1 = makeVideo({
      videoId: "st-1",
      title: "Sunday Stream 1",
      publishedAt: "2026-12-06T14:00:00Z", // Sunday 14:00 UTC -> 19:30 IST
      actualStartTime: "2026-12-06T14:00:00Z",
      liveBroadcast: true,
      liveBroadcastStatus: "completed",
      views: 4200,
    });
    const sundayStream2 = makeVideo({
      videoId: "st-2",
      title: "Sunday Stream 2",
      publishedAt: "2026-12-13T14:00:00Z",
      actualStartTime: "2026-12-13T14:00:00Z",
      liveBroadcast: true,
      liveBroadcastStatus: "completed",
      views: 3800,
    });

    const fromBroadcasts = recommendBestLiveSessionTime([makeVideo(), sundayStream1, sundayStream2], {
      timeZone: "UTC",
      now: new Date("2026-12-14T10:00:00Z"),
    });
    assert.equal(fromBroadcasts.basedOn, "past_broadcasts");
    assert.equal(fromBroadcasts.broadcastSampleSize, 2);
    assert.equal(fromBroadcasts.recommendation.bestDayName, "Sunday");

    const fromAudienceProxy = recommendBestLiveSessionTime(
      [makeVideo({ publishedAt: "2026-12-04T18:00:00Z", views: 2500 })],
      { timeZone: "UTC", now: new Date("2026-12-14T10:00:00Z") }
    );
    assert.equal(fromAudienceProxy.basedOn, "channel_audience");
    assert.equal(fromAudienceProxy.broadcastSampleSize, 0);
    assert.match(fromAudienceProxy.recommendation.rationale, /audience activity window/i);

    const benchmarkFallback = recommendBestLiveSessionTime([], {
      timeZone: "UTC",
      now: new Date("2026-12-14T10:00:00Z"),
    });
    assert.equal(benchmarkFallback.basedOn, "benchmark_fallback");
  });
});
