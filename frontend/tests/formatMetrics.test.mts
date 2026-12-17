import test from "node:test";
import assert from "node:assert/strict";
import {
  computeFormatMetrics,
  formatAvgDeltaPct,
  formatVideoDuration,
  getTitleLimitForVideo,
  videoNeedsOptimization,
} from "../src/lib/formatMetrics.ts";
import type { ChannelVideoDto } from "../src/types/api.ts";

function makeVideo(overrides: Partial<ChannelVideoDto>): ChannelVideoDto {
  return {
    videoId: "vid1234567",
    title: "Default Title",
    url: "https://www.youtube.com/watch?v=vid1234567",
    thumbnailUrl: "",
    publishedAt: "2026-12-01T12:00:00Z",
    views: 1000,
    ratingAverage: 4.9,
    ratingCount: 50,
    descriptionSnippet: "A detailed description covering all key points and timestamps in this full episode.",
    shortVideo: false,
    titleLength: 13,
    ...overrides,
  };
}

test("computeFormatMetrics separates Shorts and Long-Form baselines and rules", () => {
  const longVideos: ChannelVideoDto[] = [
    makeVideo({
      videoId: "long1",
      title: "Full Boss Guide Walkthrough",
      publishedAt: "2026-12-01T10:00:00Z",
      views: 600,
      ratingCount: 30,
      titleLength: 27,
      durationSeconds: 720,
      watchTimeMinutes: 180,
      avgViewDurationSeconds: 360,
      commentsCount: 12,
      subscribersGained: 8,
      hasCaptions: true,
    }),
    makeVideo({
      videoId: "long2",
      title: "An Extraordinarily Long Episode Title That Exceeds Sixty Mobile Characters Limit",
      publishedAt: "2026-12-05T10:00:00Z",
      views: 200,
      ratingCount: 10,
      descriptionSnippet: "Too short",
      titleLength: 81,
      durationSeconds: 600,
      watchTimeMinutes: 60,
      avgViewDurationSeconds: 240,
      commentsCount: 2,
      subscribersGained: 1,
      hasCaptions: false,
    }),
  ];

  const shorts: ChannelVideoDto[] = [
    makeVideo({
      videoId: "short1",
      title: "Insane 1v4 Clutch #shorts",
      publishedAt: "2026-12-02T10:00:00Z",
      views: 5000,
      ratingCount: 400,
      descriptionSnippet: "",
      shortVideo: true,
      titleLength: 25,
      durationSeconds: 32,
      avgViewDurationSeconds: 34,
    }),
    makeVideo({
      videoId: "short2",
      title: "Why This Build Breaks The Entire Meta Right Now!! (55 chars!)",
      publishedAt: "2026-12-04T10:00:00Z",
      views: 3000,
      ratingCount: 160,
      descriptionSnippet: "Quick clip",
      shortVideo: true,
      titleLength: 55,
      durationSeconds: 28,
      avgViewDurationSeconds: 21,
    }),
  ];

  const longStats = computeFormatMetrics(longVideos, "long");
  const shortStats = computeFormatMetrics(shorts, "short");

  assert.equal(longStats.avgViews, 400);
  assert.equal(longStats.titleLimit, 60);
  assert.equal(longStats.crispTitlesCount, 1);
  assert.equal(longStats.needsOptimizationCount, 1);
  assert.equal(longStats.formatPackagingReadyCount, 1);
  assert.equal(longStats.avgUploadGapDays, 4);
  assert.equal(longStats.totalWatchTimeHours, 4);
  assert.equal(longStats.captionsReadyCount, 1);

  assert.equal(shortStats.avgViews, 4000);
  assert.equal(shortStats.titleLimit, 50);
  assert.equal(shortStats.crispTitlesCount, 1);
  assert.equal(shortStats.truncatedTitlesCount, 1);
  assert.equal(shortStats.formatPackagingReadyCount, 1);
  assert.equal(shortStats.avgUploadGapDays, 2);
  assert.equal(shortStats.avgDurationSeconds, 30);
  assert.ok(shortStats.avgCompletionPct > 80);

  // Shorts are not penalized for empty descriptions when above Short avg and <=50 chars
  assert.equal(videoNeedsOptimization(shorts[0], shortStats.avgViews), false);
  // Shorts over 50 chars or below Short avg DO need optimization
  assert.equal(videoNeedsOptimization(shorts[1], shortStats.avgViews), true);
  assert.equal(getTitleLimitForVideo(shorts[0]), 50);
  assert.equal(getTitleLimitForVideo(longVideos[0]), 60);
});

test("formatAvgDeltaPct and formatVideoDuration format edge cases cleanly", () => {
  assert.equal(formatAvgDeltaPct(5000, 4000), 25);
  assert.equal(formatAvgDeltaPct(2000, 4000), -50);
  assert.equal(formatVideoDuration(0), "—");
  assert.equal(formatVideoDuration(45), "45s");
  assert.equal(formatVideoDuration(125), "2:05");
  assert.equal(formatVideoDuration(3665), "1:01:05");
});
