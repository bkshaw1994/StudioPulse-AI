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

  it("unlocks subscriber and likes milestone stamps progressively up to max tier", () => {
    const silver = computeCreatorRankSummary(
      makeSnapshot({
        subscriberText: "250K subscribers",
        channelTotalViews: 2_500_000,
        totalLikes: 1_500,
        videoCount: 60,
      })
    );
    assert.equal(silver.currentRank?.rankTitle, "Silver Creator");
    assert.equal(silver.nextRank?.rankTitle, "Gold Creator");
    assert.equal(silver.remainingSubscribersToNext, 750_000);
    assert.equal(silver.likes, 1_500);
    assert.deepEqual(
      silver.stamps.filter((s) => s.category === "likes" && s.unlocked).map((s) => s.id),
      ["likes-100", "likes-500", "likes-1k"]
    );

    const redDiamond = computeCreatorRankSummary(
      makeSnapshot({
        subscriberText: "120M subscribers",
        channelTotalViews: 50_000_000,
        totalLikes: 1_200_000,
        videoCount: 100,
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
    assert.equal(hidden.currentRank, null);
    assert.equal(hidden.stampedCount, 0);
  });
});
