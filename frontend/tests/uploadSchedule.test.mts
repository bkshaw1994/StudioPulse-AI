import test from "node:test";
import assert from "node:assert/strict";
import { analyzeUploadSchedule, formatHour12 } from "../src/lib/uploadSchedule.ts";
import type { ChannelVideoDto } from "../src/types/api.ts";

function makeVideo(overrides: Partial<ChannelVideoDto>): ChannelVideoDto {
  return {
    videoId: "vid1234567",
    title: "Test Upload",
    url: "https://www.youtube.com/watch?v=vid1234567",
    thumbnailUrl: "",
    publishedAt: "2026-12-04T18:00:00Z",
    views: 1000,
    ratingAverage: 4.8,
    ratingCount: 50,
    descriptionSnippet: "Test description",
    shortVideo: false,
    titleLength: 20,
    ...overrides,
  };
}

test("analyzeUploadSchedule identifies separate peak days & hours for Long Videos vs Shorts", () => {
  // Reference "now": Thursday Dec 10, 2026 10:00 UTC
  const now = new Date("2026-12-10T10:00:00Z");

  const videos: ChannelVideoDto[] = [
    // Long videos: Fridays at 18:00 UTC vastly outperform Mondays at 08:00 UTC
    makeVideo({
      videoId: "l1",
      publishedAt: "2026-11-27T18:00:00Z", // Fri 18:00 UTC
      views: 4200,
      ratingCount: 250,
      shortVideo: false,
    }),
    makeVideo({
      videoId: "l2",
      publishedAt: "2026-12-04T18:00:00Z", // Fri 18:00 UTC
      views: 3800,
      ratingCount: 220,
      shortVideo: false,
    }),
    makeVideo({
      videoId: "l3",
      publishedAt: "2026-11-30T08:00:00Z", // Mon 08:00 UTC
      views: 700,
      ratingCount: 20,
      shortVideo: false,
    }),
    makeVideo({
      videoId: "l4",
      publishedAt: "2026-12-07T08:00:00Z", // Mon 08:00 UTC
      views: 900,
      ratingCount: 30,
      shortVideo: false,
    }),

    // Shorts: Saturdays at 21:00 UTC vastly outperform Tuesdays at 11:00 UTC
    makeVideo({
      videoId: "s1",
      publishedAt: "2026-11-28T21:00:00Z", // Sat 21:00 UTC
      views: 14000,
      ratingCount: 900,
      shortVideo: true,
    }),
    makeVideo({
      videoId: "s2",
      publishedAt: "2026-12-05T21:00:00Z", // Sat 21:00 UTC
      views: 12000,
      ratingCount: 750,
      shortVideo: true,
    }),
    makeVideo({
      videoId: "s3",
      publishedAt: "2026-12-01T11:00:00Z", // Tue 11:00 UTC
      views: 2500,
      ratingCount: 80,
      shortVideo: true,
    }),
    makeVideo({
      videoId: "s4",
      publishedAt: "2026-12-08T11:00:00Z", // Tue 11:00 UTC
      views: 3100,
      ratingCount: 95,
      shortVideo: true,
    }),
  ];

  const report = analyzeUploadSchedule(videos, { timeZone: "UTC", now });

  assert.equal(report.timeZone, "UTC");
  assert.equal(report.longForm.confidence, "data-backed");
  assert.equal(report.longForm.bestDayName, "Friday");
  assert.equal(report.longForm.bestHour24, 18);
  assert.equal(report.longForm.bestTimeFormatted, "6:00 PM");
  assert.equal(report.longForm.nextUploadDateIso, "2026-12-11");
  assert.equal(report.longForm.daysFromNowLabel, "Tomorrow");
  assert.ok(report.longForm.expectedLiftPct > 50);

  assert.equal(report.shorts.confidence, "data-backed");
  assert.equal(report.shorts.bestDayName, "Saturday");
  assert.equal(report.shorts.bestHour24, 21);
  assert.equal(report.shorts.bestTimeFormatted, "9:00 PM");
  assert.equal(report.shorts.nextUploadDateIso, "2026-12-12");
  assert.equal(report.shorts.daysFromNowLabel, "In 2 days");
  assert.equal(report.shorts.heatmap.length, 42);
});

test("analyzeUploadSchedule falls back cleanly when catalog has no dated videos", () => {
  const report = analyzeUploadSchedule([], {
    timeZone: "UTC",
    now: new Date("2026-12-10T10:00:00Z"),
  });

  assert.equal(report.longForm.confidence, "benchmark-fallback");
  assert.equal(report.longForm.bestDayName, "Friday");
  assert.equal(report.shorts.confidence, "benchmark-fallback");
  assert.equal(report.shorts.bestDayName, "Saturday");
  assert.equal(formatHour12(0), "12:00 AM");
  assert.equal(formatHour12(13), "1:00 PM");
});
