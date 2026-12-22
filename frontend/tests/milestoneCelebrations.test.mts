import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ChannelSnapshotDto } from "../src/types/api.ts";
import {
  buildCelebrationPost,
  getShareableMilestones,
} from "../src/lib/milestoneCelebrations.ts";

function makeSnapshot(overrides: Partial<ChannelSnapshotDto> = {}): ChannelSnapshotDto {
  return {
    channelId: "UC123",
    channelTitle: "Studio Pulse",
    channelUrl: "https://youtube.com/@studiopulse",
    avatarUrl: null,
    subscriberText: "1.7K subscribers",
    channelDescription: null,
    videoCount: 2,
    totalViews: 125_000,
    averageViews: 62_500,
    medianViews: 62_500,
    maxViews: 125_000,
    topVideoTitle: "A big video",
    averageDaysBetweenUploads: 4,
    shortsCount: 0,
    longFormCount: 2,
    videos: [
      {
        videoId: "video123456",
        title: "A big video",
        url: "https://youtube.com/watch?v=video123456",
        thumbnailUrl: "",
        publishedAt: "2026-12-01T00:00:00Z",
        views: 125_000,
        ratingAverage: 0,
        ratingCount: 1_200,
        descriptionSnippet: "",
        shortVideo: false,
        titleLength: 11,
      },
      {
        videoId: "short123456",
        title: "Viral Moment",
        url: "https://youtube.com/shorts/short123456",
        thumbnailUrl: "",
        publishedAt: "2026-12-02T00:00:00Z",
        views: 15_000,
        ratingAverage: 0,
        ratingCount: 80,
        descriptionSnippet: "",
        shortVideo: true,
        titleLength: 12,
      },
    ],
    channelTotalViews: 175_000,
    ...overrides,
  };
}

describe("milestone celebrations", () => {
  it("detects achieved subscriber, channel view, channel like, video, and Short like milestones", () => {
    const milestones = getShareableMilestones(makeSnapshot());

    assert.deepEqual(
      milestones.map(({ id }) => id),
      [
        "subscribers-1000",
        "channel-views-100000",
        "channel-likes-1000",
        "video-views-video123456",
        "video-likes-video123456",
        "video-views-short123456",
        "short-likes-short123456",
      ]
    );
    assert.equal(milestones[0].value, 1_700);
    assert.equal(milestones[2].title, "1K likes");
    assert.equal(milestones[3].title, '100K views on "A big video"');
    assert.equal(milestones[4].title, '1K likes on "A big video"');
    assert.equal(milestones[6].title, '50 likes on Short "Viral Moment"');
  });

  it("does not mistake recent video views for lifetime channel views", () => {
    const milestones = getShareableMilestones(
      makeSnapshot({ channelTotalViews: undefined, videos: [] })
    );

    assert.equal(milestones.some((milestone) => milestone.metric === "channel_views"), false);
  });

  it("creates a post that includes the channel or video link", () => {
    const snapshot = makeSnapshot();
    const milestone = getShareableMilestones(snapshot)[4];

    const post = buildCelebrationPost(snapshot, milestone);

    assert.match(post, /Studio Pulse/);
    assert.match(post, /1K likes on "A big video"/);
    assert.match(post, /https:\/\/youtube\.com\/watch\?v=video123456/);
    assert.match(post, /What would you like to see next\?/);
  });

  it("returns no shareable milestone when metrics have not reached a supported threshold", () => {
    const milestones = getShareableMilestones(
      makeSnapshot({
        subscriberText: "10 subscribers",
        channelTotalViews: 999,
        videos: [],
      })
    );

    assert.deepEqual(milestones, []);
  });
});
