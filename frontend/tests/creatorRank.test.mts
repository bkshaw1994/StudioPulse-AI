import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeCreatorRankSummary, parseSubscriberCount } from "../src/lib/creatorRank.ts";
import type { ChannelSnapshotDto } from "../src/types/api.ts";

function makeSnapshot(overrides: Partial<ChannelSnapshotDto> = {}): ChannelSnapshotDto {
  return {
    channelId: "UC123",
    channelTitle: "BK Gaming",
    channelUrl: "https://youtube.com/@bkshaw1994",
    avatarUrl: null,
    subscriberText: "42 subscribers",
    channelDescription: null,
    videoCount: 17,
    totalViews: 1741,
    averageViews: 102,
    medianViews: 80,
    maxViews: 400,
    topVideoTitle: "Boss Guide",
    averageDaysBetweenUploads: 3,
    shortsCount: 5,
    longFormCount: 12,
    videos: [],
    channelTotalViews: 1741,
    ...overrides,
  };
}

describe("creatorRank milestone and stamp system", () => {
  it("parses subscriber count strings accurately or returns null", () => {
    assert.equal(parseSubscriberCount(null), null);
    assert.equal(parseSubscriberCount("   "), null);
    assert.equal(parseSubscriberCount("hidden"), null);
    assert.equal(parseSubscriberCount("42 subscribers"), 42);
    assert.equal(parseSubscriberCount("1,500 subscribers"), 1500);
    assert.equal(parseSubscriberCount("1.25K subscribers"), 1250);
    assert.equal(parseSubscriberCount("10.3M subscribers"), 10_300_000);
    assert.equal(parseSubscriberCount("1.5B subscribers"), 1_500_000_000);
  });

  it("returns unranked and zero unlocked stamps when snapshot is null", () => {
    const empty = computeCreatorRankSummary(null);
    assert.equal(empty.hasLiveMetrics, false);
    assert.equal(empty.currentRank, null);
    assert.equal(empty.nextRank, null);
    assert.equal(empty.stampedCount, 0);
    assert.ok(empty.totalStampCount > 0);
    assert.ok(empty.stamps.every((s) => !s.unlocked && s.progressPct === 0));
  });

  it("assigns Newcomer rank and stamps views/uploads accurately for 42-sub channel", () => {
    const summary = computeCreatorRankSummary(makeSnapshot());
    assert.equal(summary.subscribers, 42);
    assert.equal(summary.views, 1741);
    assert.equal(summary.uploads, 17);
    assert.equal(summary.currentRank?.rankTitle, "Newcomer");
    assert.equal(summary.nextRank?.rankTitle, "Spark");
    assert.equal(summary.remainingSubscribersToNext, 8);
    assert.equal(summary.progressToNextPct, 84);

    // 1K views, 1 upload, 10 uploads unlocked (3 stamps)
    const unlockedIds = summary.stamps.filter((s) => s.unlocked).map((s) => s.id);
    assert.deepEqual(unlockedIds, ["views-1k", "uploads-1", "uploads-10"]);
    assert.equal(summary.stampedCount, 3);
  });

  it("unlocks subscriber, channel likes, video likes, and Short likes milestone stamps progressively up to max tier", () => {
    const silver = computeCreatorRankSummary(
      makeSnapshot({
        subscriberText: "250K subscribers",
        channelTotalViews: 2_500_000,
        totalLikes: 1_500,
        videoCount: 60,
        videos: [
          {
            videoId: "vid1",
            title: "Deep Dive",
            url: "https://youtube.com/watch?v=vid1",
            thumbnailUrl: "",
            publishedAt: "2026-12-01T00:00:00Z",
            views: 25_000,
            ratingAverage: 0,
            ratingCount: 620,
            descriptionSnippet: "",
            shortVideo: false,
            titleLength: 9,
          },
          {
            videoId: "short1",
            title: "Quick Tip",
            url: "https://youtube.com/shorts/short1",
            thumbnailUrl: "",
            publishedAt: "2026-12-02T00:00:00Z",
            views: 9_000,
            ratingAverage: 0,
            ratingCount: 140,
            descriptionSnippet: "",
            shortVideo: true,
            titleLength: 9,
          },
        ],
      })
    );
    assert.equal(silver.currentRank?.rankTitle, "Silver Creator");
    assert.equal(silver.nextRank?.rankTitle, "Gold Creator");
    assert.equal(silver.remainingSubscribersToNext, 750_000);
    assert.equal(silver.likes, 1_500);
    assert.equal(silver.topLongVideoLikes, 620);
    assert.equal(silver.topShortLikes, 140);
    assert.deepEqual(
      silver.stamps.filter((s) => s.category === "likes" && s.unlocked).map((s) => s.id),
      ["likes-100", "likes-500", "likes-1k"]
    );
    assert.deepEqual(
      silver.stamps.filter((s) => s.category === "video_likes" && s.unlocked).map((s) => s.id),
      ["video-likes-25", "video-likes-50", "video-likes-100", "video-likes-500"]
    );
    assert.deepEqual(
      silver.stamps.filter((s) => s.category === "short_likes" && s.unlocked).map((s) => s.id),
      ["short-likes-25", "short-likes-50", "short-likes-100"]
    );

    const redDiamond = computeCreatorRankSummary(
      makeSnapshot({
        subscriberText: "120M subscribers",
        channelTotalViews: 50_000_000,
        totalLikes: 1_200_000,
        videoCount: 100,
        videos: [
          {
            videoId: "top-vid",
            title: "Viral Long",
            url: "https://youtube.com/watch?v=top-vid",
            thumbnailUrl: "",
            publishedAt: "2026-12-01T00:00:00Z",
            views: 500_000,
            ratingAverage: 0,
            ratingCount: 15_000,
            descriptionSnippet: "",
            shortVideo: false,
            titleLength: 10,
          },
          {
            videoId: "top-short",
            title: "Viral Short",
            url: "https://youtube.com/shorts/top-short",
            thumbnailUrl: "",
            publishedAt: "2026-12-02T00:00:00Z",
            views: 300_000,
            ratingAverage: 0,
            ratingCount: 12_000,
            descriptionSnippet: "",
            shortVideo: true,
            titleLength: 11,
          },
        ],
      })
    );
    assert.equal(redDiamond.currentRank?.rankTitle, "Red Diamond");
    assert.equal(redDiamond.nextRank, null);
    assert.equal(redDiamond.progressToNextPct, 100);
    assert.equal(redDiamond.remainingSubscribersToNext, 0);
    assert.equal(redDiamond.stampedCount, redDiamond.totalStampCount);
  });

  it("handles hidden subscribers cleanly without faking subscriber rank", () => {
    const hidden = computeCreatorRankSummary(
      makeSnapshot({ subscriberText: null, channelTotalViews: undefined, totalViews: 0, videos: [], videoCount: 0 })
    );
    assert.equal(hidden.subscribers, null);
    assert.equal(hidden.views, null);
    assert.equal(hidden.likes, null);
    assert.equal(hidden.topLongVideoLikes, null);
    assert.equal(hidden.topShortLikes, null);
    assert.equal(hidden.currentRank, null);
    assert.equal(hidden.stampedCount, 0);
  });

  it("unlocks Instagram follower, reels, likes, and plays stamps when Instagram overview is connected", () => {
    const withIg = computeCreatorRankSummary(makeSnapshot(), {
      connected: true,
      igUserId: "178414",
      username: "bk_creator",
      profileName: "BK Creator",
      profilePictureUrl: null,
      followersCount: 1_250,
      followsCount: 40,
      mediaCount: 14,
      totalReelsPublishedFromStudio: 3,
      totalRecentLikes: 320,
      totalRecentComments: 25,
      totalRecentPlays: 12_500,
      recentMedia: [],
      note: null,
    });

    assert.equal(withIg.instagramFollowers, 1_250);
    assert.equal(withIg.instagramReelsCount, 14);
    assert.equal(withIg.instagramLikes, 320);
    assert.equal(withIg.instagramPlays, 12_500);
    const unlockedIds = new Set(withIg.stamps.filter((s) => s.unlocked).map((s) => s.id));
    assert.ok(unlockedIds.has("ig-followers-1"));
    assert.ok(unlockedIds.has("ig-followers-1k"));
    assert.ok(unlockedIds.has("ig-reels-10"));
    assert.ok(unlockedIds.has("ig-likes-250"));
    assert.ok(unlockedIds.has("ig-plays-10k"));
  });
});
