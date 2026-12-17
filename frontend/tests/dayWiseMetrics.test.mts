import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDayWiseCsv,
  buildDayWiseReport,
  groupDayWiseEntriesByMonth,
  groupDayWiseEntriesByYear,
  sortDayWiseEntries,
} from "../src/lib/dayWiseMetrics.ts";
import { filterVideosByDateRange } from "../src/lib/graphDateRange.ts";
import { groupVideosByPeriod } from "../src/lib/graphSeries.ts";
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

test("filterVideosByDateRange keeps only valid uploads within the selected trailing period", () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  const videos = [
    makeVideo({ videoId: "inside", publishedAt: "2026-12-12T12:00:00Z" }),
    makeVideo({ videoId: "outside", publishedAt: "2026-12-09T11:59:59Z" }),
    makeVideo({ videoId: "future", publishedAt: "2026-12-18T12:00:00Z" }),
    makeVideo({ videoId: "invalid", publishedAt: "not-a-date" }),
  ];

  assert.deepEqual(
    filterVideosByDateRange(videos, 7, now).map((video) => video.videoId),
    ["inside"]
  );
  assert.deepEqual(
    filterVideosByDateRange(videos, 28, now).map((video) => video.videoId),
    ["inside", "outside"]
  );
  assert.equal(filterVideosByDateRange(videos, "all", now).length, videos.length);
});

test("groupDayWiseEntriesByMonth rolls up uploads and metrics into readable monthly buckets", () => {
  const report = buildDayWiseReport(
    [
      makeVideo({ videoId: "dec-1", publishedAt: "2026-12-01T10:00:00Z", views: 100, ratingCount: 10 }),
      makeVideo({ videoId: "dec-2", publishedAt: "2026-12-18T10:00:00Z", views: 300, ratingCount: 30 }),
      makeVideo({ videoId: "jan-1", publishedAt: "2027-01-02T10:00:00Z", views: 200, ratingCount: 10 }),
    ],
    { timeZone: "UTC" }
  );
  const monthly = groupDayWiseEntriesByMonth(report.days);

  assert.equal(monthly.length, 2);
  assert.equal(monthly[0].dateKey, "2026-12");
  assert.equal(monthly[0].totalViews, 400);
  assert.equal(monthly[0].totalUploads, 2);
  assert.equal(monthly[0].engagementPct, 10);
  assert.equal(monthly[1].dateKey, "2027-01");
  assert.equal(groupDayWiseEntriesByYear(report.days)[0].totalViews, 400);
});

test("groupVideosByPeriod computes readable format-aware upload averages", () => {
  const videos = [
    makeVideo({ videoId: "long-a", publishedAt: "2026-12-01T10:00:00Z", views: 100 }),
    makeVideo({ videoId: "long-b", publishedAt: "2026-12-08T10:00:00Z", views: 300 }),
    makeVideo({ videoId: "short", publishedAt: "2026-12-12T10:00:00Z", views: 500, shortVideo: true }),
  ];
  const monthly = groupVideosByPeriod(videos, "month");

  assert.equal(monthly.length, 1);
  assert.equal(monthly[0].label, "Dec 2026");
  assert.equal(monthly[0].longCount, 2);
  assert.equal(monthly[0].longAverageViews, 200);
  assert.equal(monthly[0].shortAverageViews, 500);
  assert.equal(groupVideosByPeriod(videos, "year")[0].label, "2026");
});
