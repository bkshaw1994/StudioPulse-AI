import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDayWiseCsv,
  buildDayWiseReport,
  sortDayWiseEntries,
} from "../src/lib/dayWiseMetrics.ts";
import type { ChannelVideoDto } from "../src/types/api.ts";

function makeVideo(overrides: Partial<ChannelVideoDto>): ChannelVideoDto {
  return {
    videoId: "vid123",
    title: "Sample Upload",
    url: "https://www.youtube.com/watch?v=vid123",
    thumbnailUrl: "",
    publishedAt: "2026-12-01T15:00:00Z",
    views: 1000,
    ratingAverage: 4.8,
    ratingCount: 50,
    descriptionSnippet: "Desc",
    shortVideo: false,
    titleLength: 13,
    ...overrides,
  };
}

test("buildDayWiseReport aggregates uploads by calendar date and separates Long vs Shorts", () => {
  const videos: ChannelVideoDto[] = [
    makeVideo({
      videoId: "v1",
      title: "Long Episode 1",
      publishedAt: "2026-12-01T14:00:00Z",
      views: 1200,
      ratingCount: 60,
      shortVideo: false,
    }),
    makeVideo({
      videoId: "v2",
      title: "Teaser Short",
      publishedAt: "2026-12-01T19:00:00Z",
      views: 3800,
      ratingCount: 340,
      shortVideo: true,
    }),
    makeVideo({
      videoId: "v3",
      title: "Long Episode 2",
      publishedAt: "2026-12-04T16:00:00Z",
      views: 900,
      ratingCount: 45,
      shortVideo: false,
    }),
  ];

  const report = buildDayWiseReport(videos, { timeZone: "UTC", includeZeroDays: false });

  assert.equal(report.summary.activeUploadDays, 2);
  assert.equal(report.summary.multiUploadDays, 1);
  assert.equal(report.summary.totalDaysSpan, 4); // Dec 1..Dec 4 inclusive
  assert.equal(report.summary.totalViews, 5900);
  assert.equal(report.summary.bestDay?.dateKey, "2026-12-01");
  assert.equal(report.summary.bestDay?.longCount, 1);
  assert.equal(report.summary.bestDay?.shortCount, 1);
  assert.equal(report.summary.bestDay?.longViews, 1200);
  assert.equal(report.summary.bestDay?.shortViews, 3800);
  assert.equal(report.summary.bestDay?.engagementPct, 8);

  const withZeroDays = buildDayWiseReport(videos, { timeZone: "UTC", includeZeroDays: true });
  assert.equal(withZeroDays.days.length, 4);
  assert.equal(withZeroDays.days[1].totalUploads, 0);
  assert.equal(withZeroDays.days[1].dateKey, "2026-12-02");
});

test("sortDayWiseEntries, formatScope, and buildDayWiseCsv behave accurately", () => {
  const videos: ChannelVideoDto[] = [
    makeVideo({ videoId: "a", title: 'Quote, "Title"', publishedAt: "2026-12-02T10:00:00Z", views: 400, ratingCount: 10, shortVideo: false }),
    makeVideo({ videoId: "b", title: "Short A", publishedAt: "2026-12-05T10:00:00Z", views: 2000, ratingCount: 200, shortVideo: true }),
  ];

  const shortsOnly = buildDayWiseReport(videos, { timeZone: "UTC", formatScope: "short" });
  assert.equal(shortsOnly.days.length, 1);
  assert.equal(shortsOnly.days[0].shortCount, 1);

  const all = buildDayWiseReport(videos, { timeZone: "UTC" });
  const byViews = sortDayWiseEntries(all.days, "most_views");
  assert.equal(byViews[0].dateKey, "2026-12-05");

  const byOldest = sortDayWiseEntries(all.days, "oldest");
  assert.equal(byOldest[0].dateKey, "2026-12-02");

  const csv = buildDayWiseCsv(byOldest);
  assert.ok(csv.startsWith("Date,Weekday,TotalUploads"));
  assert.ok(csv.includes('"Quote, ""Title"""'));
});
