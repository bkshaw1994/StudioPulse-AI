import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildInstagramChannelSnapshot,
  buildInstagramImprovementDiagnostics,
  cleanInstagramHandle,
  instagramUsesPlayMetrics,
} from "../src/lib/instagramAnalytics.ts";
import type { InstagramOverviewResponse } from "../src/types/api.ts";

function makeOverview(
  overrides: Partial<InstagramOverviewResponse> = {}
): InstagramOverviewResponse {
  return {
    connected: true,
    igUserId: "17841401234567890",
    username: "@SilentQuestPS5",
    profileName: "SilentQuest Gaming",
    profilePictureUrl: "https://cdn.example.com/avatar.jpg",
    followersCount: 1840,
    followsCount: 120,
    mediaCount: 14,
    totalReelsPublishedFromStudio: 2,
    totalRecentLikes: 320,
    totalRecentComments: 24,
    totalRecentPlays: 9500,
    recentMedia: [
      {
        id: "ig-1",
        caption: "Clutch boss finisher\nWatch full on YouTube",
        mediaType: "VIDEO",
        mediaProductType: "REELS",
        permalink: "https://www.instagram.com/reel/AAA111/",
        thumbnailUrl: "https://cdn.example.com/thumb1.jpg",
        timestamp: "2026-12-10T10:00:00+0000",
        likeCount: 200,
        commentsCount: 15,
        playsCount: 6500,
      },
      {
        id: "ig-2",
        caption: "Boss setup carousel breakdown",
        mediaType: "CAROUSEL_ALBUM",
        mediaProductType: "FEED",
        permalink: "https://www.instagram.com/p/BBB222/",
        thumbnailUrl: null,
        timestamp: "2026-12-20T10:00:00+0000",
        likeCount: 120,
        commentsCount: 9,
        playsCount: 3000,
      },
    ],
    note: null,
    ...overrides,
  };
}

describe("instagramAnalytics", () => {
  it("normalizes handles and strips placeholder username", () => {
    assert.equal(cleanInstagramHandle("@SilentQuestPS5"), "SilentQuestPS5");
    assert.equal(cleanInstagramHandle("instagram_creator"), "");
    assert.equal(cleanInstagramHandle(null), "");
  });

  it("maps InstagramOverviewResponse with play metrics into ChannelSnapshotDto", () => {
    const overview = makeOverview();
    assert.equal(instagramUsesPlayMetrics(overview), true);
    assert.equal(instagramUsesPlayMetrics(null), false);

    const snapshot = buildInstagramChannelSnapshot(overview);
    assert.equal(snapshot.channelId, "17841401234567890");
    assert.equal(snapshot.channelTitle, "SilentQuest Gaming");
    assert.equal(
      snapshot.channelUrl,
      "https://www.instagram.com/SilentQuestPS5/"
    );
    assert.equal(snapshot.subscriberText, "1,840 followers");
    assert.equal(snapshot.videoCount, 2);
    assert.equal(snapshot.totalViews, 9500);
    assert.equal(snapshot.averageViews, 4750);
    assert.equal(snapshot.medianViews, 4750);
    assert.equal(snapshot.maxViews, 6500);
    assert.equal(snapshot.shortsCount, 1);
    assert.equal(snapshot.longFormCount, 1);
    assert.equal(snapshot.averageDaysBetweenUploads, 10);
    assert.equal(snapshot.videos[0].title, "Clutch boss finisher");
    assert.equal(snapshot.videos[0].shortVideo, true);
    assert.equal(snapshot.videos[1].shortVideo, false);
  });

  it("falls back to interaction counts and handle URL when plays and profileName are absent", () => {
    const overview = makeOverview({
      username: "instagram_creator",
      profileName: null,
      followersCount: null,
      totalRecentPlays: 0,
      recentMedia: [
        {
          id: "ig-3",
          caption: null,
          mediaType: "VIDEO",
          mediaProductType: "REELS",
          permalink: null,
          thumbnailUrl: null,
          timestamp: "2026-12-21T12:00:00+0000",
          likeCount: 55,
          commentsCount: 5,
          playsCount: null,
        },
        {
          id: "ig-4",
          caption: "",
          mediaType: "IMAGE",
          mediaProductType: "FEED",
          permalink: "https://www.instagram.com/p/CCC/",
          thumbnailUrl: null,
          timestamp: "2026-12-22T12:00:00+0000",
          likeCount: 20,
          commentsCount: 0,
          playsCount: null,
        },
        {
          id: "ig-5",
          caption: "Single line hook",
          mediaType: "VIDEO",
          mediaProductType: "REELS",
          permalink: "https://www.instagram.com/reel/DDD/",
          thumbnailUrl: null,
          timestamp: "2026-12-23T12:00:00+0000",
          likeCount: 40,
          commentsCount: 10,
          playsCount: null,
        },
      ],
    });

    assert.equal(instagramUsesPlayMetrics(overview), false);
    const snapshot = buildInstagramChannelSnapshot(overview);
    assert.equal(snapshot.channelTitle, "Instagram Reels");
    assert.equal(snapshot.channelUrl, "https://www.instagram.com/");
    assert.equal(snapshot.totalViews, 130);
    assert.equal(snapshot.medianViews, 50);
    assert.equal(snapshot.videos[0].title, "Instagram Reel");
    assert.equal(snapshot.videos[1].title, "Instagram Post");
  });

  it("builds Instagram improvement diagnostics for disconnected, empty, and active accounts", () => {
    assert.deepEqual(buildInstagramImprovementDiagnostics(null), []);
    assert.deepEqual(
      buildInstagramImprovementDiagnostics(makeOverview({ connected: false })),
      []
    );

    const emptyDiag = buildInstagramImprovementDiagnostics(
      makeOverview({ recentMedia: [] })
    );
    assert.equal(emptyDiag.length, 1);
    assert.equal(emptyDiag[0].area, "Recent Reels Catalog Empty");

    const longHook = "A".repeat(65);
    const gapsDiag = buildInstagramImprovementDiagnostics(
      makeOverview({
        totalReelsPublishedFromStudio: 0,
        totalRecentLikes: 80,
        totalRecentComments: 0,
        recentMedia: [
          {
            id: "ig-a",
            caption: longHook,
            mediaType: "IMAGE",
            mediaProductType: "FEED",
            permalink: null,
            thumbnailUrl: null,
            timestamp: "2026-12-01T10:00:00+0000",
            likeCount: 40,
            commentsCount: 0,
            playsCount: 100,
          },
          {
            id: "ig-b",
            caption: longHook,
            mediaType: "IMAGE",
            mediaProductType: "FEED",
            permalink: null,
            thumbnailUrl: null,
            timestamp: "2026-12-20T10:00:00+0000",
            likeCount: 40,
            commentsCount: 0,
            playsCount: 120,
          },
        ],
      })
    );
    const areas = gapsDiag.map((d) => d.area);
    assert.ok(areas.includes("Reel First-Line Hook Length"));
    assert.ok(areas.includes("Instagram Reels Discovery Ratio"));
    assert.ok(areas.includes("Instagram Posting Cadence"));
    assert.ok(areas.includes("Studio Cross-Posting Workflow"));
    assert.ok(areas.includes("Comment Conversation Prompts"));
  });
});
