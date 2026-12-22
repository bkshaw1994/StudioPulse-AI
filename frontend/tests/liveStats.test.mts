import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeFormatLikesStats,
  computeLiveStatsSummary,
  formatLiveCount,
  formatLiveCurrencyUsd,
  formatSubscriberDisplay,
} from "../src/lib/liveStats.ts";
import type { ChannelSnapshotDto } from "../src/types/api.ts";

function makeSnapshot(overrides: Partial<ChannelSnapshotDto> = {}): ChannelSnapshotDto {
  return {
    channelId: "UC123",
    channelTitle: "BK Gaming",
    channelUrl: "https://youtube.com/@bkshaw1994",
    avatarUrl: null,
    subscriberText: "1500 subscribers",
    channelDescription: null,
    videoCount: 2,
    totalViews: 4000,
    averageViews: 2000,
    medianViews: 2000,
    maxViews: 2500,
    topVideoTitle: "Boss Guide",
    averageDaysBetweenUploads: 2,
    shortsCount: 1,
    longFormCount: 1,
    videos: [
      {
        videoId: "v1",
        title: "Boss Guide",
        url: "https://youtube.com/watch?v=v1",
        thumbnailUrl: "",
        publishedAt: "2026-12-01T10:00:00Z",
        views: 2500,
        ratingAverage: 0,
        ratingCount: 100,
        descriptionSnippet: "",
        shortVideo: false,
        titleLength: 10,
        commentsCount: 18,
      },
      {
        videoId: "v2",
        title: "Quick Clutch",
        url: "https://youtube.com/shorts/v2",
        thumbnailUrl: "",
        publishedAt: "2026-12-02T10:00:00Z",
        views: 1500,
        ratingAverage: 0,
        ratingCount: 80,
        descriptionSnippet: "",
        shortVideo: true,
        titleLength: 12,
        commentsCount: 7,
      },
    ],
    ...overrides,
  };
}

describe("liveStats helpers", () => {
  it("formats subscriber strings cleanly or returns dash when missing", () => {
    assert.equal(formatSubscriberDisplay(null), "—");
    assert.equal(formatSubscriberDisplay("   subscribers "), "—");
    assert.equal(formatSubscriberDisplay("1500 subscribers"), "1,500");
    assert.equal(formatSubscriberDisplay("12.4K subscribers"), "12.4K");
  });

  it("formats counts and USD currency cleanly or returns dash when unavailable", () => {
    assert.equal(formatLiveCount(null), "—");
    assert.equal(formatLiveCount(0), "0");
    assert.equal(formatLiveCount(-5), "—");
    assert.equal(formatLiveCount(125430), "125,430");
    assert.equal(formatLiveCurrencyUsd(null), "—");
    assert.equal(formatLiveCurrencyUsd(-1), "—");
    assert.equal(formatLiveCurrencyUsd(142.85), "$142.85");
  });

  it("returns dashes when snapshot is null", () => {
    const empty = computeLiveStatsSummary(null);
    assert.deepEqual(empty, {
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
    });
  });

  it("uses synced YouTube Analytics revenue, lifetime views, likes, and comments when available", () => {
    const summary = computeLiveStatsSummary(
      makeSnapshot({
        channelTotalViews: 25000,
        totalLikes: 320,
        totalComments: 40,
        estimatedRevenueUsd: 312.45,
        revenueSynced: true,
      })
    );
    assert.equal(summary.subscribersDisplay, "1,500");
    assert.equal(summary.viewsCount, 25000);
    assert.equal(summary.viewsDisplay, "25,000");
    assert.equal(summary.likesCount, 320);
    assert.equal(summary.likesDisplay, "320");
    assert.equal(summary.moneyEarnedUsd, 312.45);
    assert.equal(summary.moneyEarnedDisplay, "$312.45");
    assert.equal(summary.moneySynced, true);
    assert.equal(summary.commentsCount, 40);
    assert.equal(summary.commentsDisplay, "40");
  });

  it("shows dash for money earned when revenue is not synced (no dummy RPM data)", () => {
    const summary = computeLiveStatsSummary(makeSnapshot());
    assert.equal(summary.subscribersDisplay, "1,500");
    assert.equal(summary.viewsCount, 4000);
    assert.equal(summary.likesCount, 180);
    assert.equal(summary.likesDisplay, "180");
    assert.equal(summary.commentsCount, 25);
    assert.equal(summary.moneySynced, false);
    assert.equal(summary.moneyEarnedUsd, null);
    assert.equal(summary.moneyEarnedDisplay, "—");

    const negativeRev = computeLiveStatsSummary(makeSnapshot({ revenueSynced: true, estimatedRevenueUsd: -3 }));
    assert.equal(negativeRev.moneyEarnedUsd, 0);
    assert.equal(negativeRev.moneyEarnedDisplay, "$0.00");

    const noVideos = computeLiveStatsSummary(
      makeSnapshot({ subscriberText: null, totalViews: 0, videos: [] })
    );
    assert.equal(noVideos.subscribersDisplay, "—");
    assert.equal(noVideos.viewsDisplay, "—");
    assert.equal(noVideos.likesDisplay, "—");
    assert.equal(noVideos.commentsDisplay, "—");
    assert.equal(noVideos.moneyEarnedDisplay, "—");
  });

  it("computes per-video and Shorts likes totals, averages, and highs", () => {
    assert.deepEqual(computeFormatLikesStats(null), {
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
    });

    const stats = computeFormatLikesStats(makeSnapshot());
    assert.equal(stats.longVideosCount, 1);
    assert.equal(stats.shortsCount, 1);
    assert.equal(stats.longLikesCount, 100);
    assert.equal(stats.longLikesDisplay, "100");
    assert.equal(stats.avgLongLikesDisplay, "100");
    assert.equal(stats.shortLikesCount, 80);
    assert.equal(stats.shortLikesDisplay, "80");
    assert.equal(stats.avgShortLikesDisplay, "80");
    assert.equal(stats.topLongVideoLikes, 100);
    assert.equal(stats.topShortLikes, 80);
  });
});
