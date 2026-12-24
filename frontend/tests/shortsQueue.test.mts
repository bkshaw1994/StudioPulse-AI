import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildShortCutPreviewUrl,
  computeNextFutureShortSlotIso,
  findActiveCaptionBeat,
  findUnqueuedLongVideos,
  formatAiEditBadgeSummary,
  formatQueuedShortCopyBundle,
  getLongFormVideos,
  isShortPublishedToYoutube,
  parseClipSegments,
  parseClipTimeRangeSeconds,
  SHORT_EDIT_STYLE_OPTIONS,
  toDatetimeLocalValue,
} from "../src/lib/shortsQueue.ts";
import type { ChannelVideoDto, QueuedShortResponse } from "../src/types/api.ts";

function makeVideo(id: string, shortVideo: boolean, publishedAt: string): ChannelVideoDto {
  return {
    videoId: id,
    title: `Video ${id}`,
    url: shortVideo ? `https://youtube.com/shorts/${id}` : `https://youtube.com/watch?v=${id}`,
    thumbnailUrl: "",
    publishedAt,
    views: 500,
    ratingAverage: 0,
    ratingCount: 25,
    descriptionSnippet: "",
    shortVideo,
    titleLength: 10,
  };
}

function makeQueued(id: string, sourceVideoId: string, scheduledFor: string | null, status: "READY" | "SCHEDULED" | "POSTED" = "SCHEDULED"): QueuedShortResponse {
  return {
    id,
    projectId: "proj-1",
    sourceVideoId,
    sourceVideoTitle: `Long ${sourceVideoId}`,
    sourceVideoUrl: `https://www.youtube.com/watch?v=${sourceVideoId}`,
    sourceThumbnailUrl: null,
    sourceDurationSeconds: 600,
    cutMode: "SINGLE",
    clipTimeRange: "01:10 - 01:40",
    clipSegments: ["01:10 - 01:40"],
    clipDurationSeconds: 30,
    shortTitle: "Insane Clutch Counter!",
    hookLine: "Watch what happens next!",
    onScreenText: "CLUTCH PARRY",
    verticalCropNotes: "Center 9:16 subject",
    shortsCaption: "Clutch moment #shorts #gaming",
    hashtags: ["shorts", "gaming"],
    crispScore: 94,
    scriptBeats: "0-3s Hook\n3-24s Payoff\n24-30s Loop",
    status,
    scheduledFor,
    autoCreated: true,
    publishedYoutubeVideoId: null,
    publishedYoutubeUrl: null,
    cutClipStatus: "READY",
    cutClipReady: true,
    cutClipUrl: `/api/shorts-queue/${id}/clip.mp4`,
    cutClipError: null,
    createdAt: "2026-12-10T10:00:00Z",
    updatedAt: "2026-12-10T10:00:00Z",
  };
}

describe("shortsQueue helpers", () => {
  it("filters and sorts long-form videos and detects unqueued uploads", () => {
    const videos = [
      makeVideo("long_old", false, "2026-12-01T10:00:00Z"),
      makeVideo("short_1", true, "2026-12-11T10:00:00Z"),
      makeVideo("long_new", false, "2026-12-10T10:00:00Z"),
    ];
    const longOnly = getLongFormVideos(videos);
    assert.deepEqual(longOnly.map((v) => v.videoId), ["long_new", "long_old"]);

    const queued = [makeQueued("q1", "long_old", "2026-12-14T20:00:00Z")];
    const missing = findUnqueuedLongVideos(videos, queued);
    assert.deepEqual(missing.map((v) => v.videoId), ["long_new"]);
  });

  it("computes next future Short slot and datetime-local strings", () => {
    const now = new Date("2026-12-12T08:00:00Z");
    const slot1 = computeNextFutureShortSlotIso([], now);
    assert.ok(Date.parse(slot1) > now.getTime());

    const queued = [
      makeQueued("q1", "v1", "2026-12-20T20:00:00Z", "SCHEDULED"),
      makeQueued("q2", "v2", "2026-12-25T20:00:00Z", "POSTED"),
    ];
    const slot2 = computeNextFutureShortSlotIso(queued, now);
    assert.ok(Date.parse(slot2) >= Date.parse("2026-12-22T00:00:00Z"));

    assert.equal(toDatetimeLocalValue(null), "");
    assert.equal(toDatetimeLocalValue("not-a-date"), "");
    assert.match(toDatetimeLocalValue("2026-12-20T20:30:00Z"), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it("formats a complete copy-ready Short bundle and parses multi-part Mix Short segments", () => {
    const bundle = formatQueuedShortCopyBundle(makeQueued("q1", "v1", null));
    assert.ok(bundle.includes("Title: Insane Clutch Counter!"));
    assert.ok(bundle.includes("Mode: Single Highlight Cut"));
    assert.ok(bundle.includes("Cut Range: 01:10 - 01:40 (30s)"));
    assert.ok(bundle.includes("#shorts #gaming"));

    const mixItem: QueuedShortResponse = {
      ...makeQueued("q2", "v2", null),
      cutMode: "MIX",
      clipTimeRange: "00:15 - 00:24, 02:10 - 02:19, 05:30 - 05:39",
      clipSegments: ["00:15 - 00:24", "02:10 - 02:19", "05:30 - 05:39"],
    };
    const mixBundle = formatQueuedShortCopyBundle(mixItem);
    assert.ok(mixBundle.includes("Mode: Mix Short (Full Video Summary)"));
    assert.deepEqual(
      parseClipSegments("00:15 - 00:24, 02:10 - 02:19, 05:30 - 05:39"),
      ["00:15 - 00:24", "02:10 - 02:19", "05:30 - 05:39"]
    );
    assert.deepEqual(parseClipSegments(""), []);
    assert.deepEqual(parseClipSegments("custom"), ["custom"]);
  });

  it("keeps a manually marked Short postable until YouTube returns a published URL", () => {
    const markedOnly = makeQueued("q1", "v1", null, "POSTED");
    const uploaded = { ...markedOnly, publishedYoutubeUrl: "https://youtube.com/shorts/live123" };

    assert.equal(isShortPublishedToYoutube(markedOnly), false);
    assert.equal(isShortPublishedToYoutube(uploaded), true);
  });

  it("parses clip ranges and builds YouTube cut preview URLs", () => {
    assert.deepEqual(parseClipTimeRangeSeconds(null), { startSeconds: 0, endSeconds: 30 });
    assert.deepEqual(parseClipTimeRangeSeconds("bad"), { startSeconds: 0, endSeconds: 30 });
    assert.deepEqual(parseClipTimeRangeSeconds("02:10 - 02:42"), { startSeconds: 130, endSeconds: 162 });
    assert.deepEqual(parseClipTimeRangeSeconds("01:00 - 00:40"), { startSeconds: 60, endSeconds: 90 });

    const embedUrl = buildShortCutPreviewUrl("LvK_GMColPE", "02:10 - 02:42");
    assert.equal(
      embedUrl,
      "https://www.youtube.com/embed/LvK_GMColPE?start=130&end=162&autoplay=1&rel=0&modestbranding=1"
    );
  });

  it("formats AI Edit Plan summaries and resolves timed kinetic caption beats", () => {
    assert.ok(SHORT_EDIT_STYLE_OPTIONS.some((opt) => opt.value === "VIRAL_HYPE"));
    assert.equal(formatAiEditBadgeSummary(null, "GAMING_ADRENALINE"), "GAMING ADRENALINE • AI Motion & Color");

    const plan = {
      presetName: "VIRAL_HYPE",
      hookBannerText: "WATCH THIS PLAY",
      ctaBannerText: "FULL VIDEO IN CAPTION",
      accentColorHex: "#00EAFF",
      motionCurve: "PUNCH_ZOOM",
      colorMood: "APPETIZING_WARM",
      audioProfile: "PUNCHY_VOICE",
      transitionStyle: "WHIP_SLIDE",
      pacingMultiplier: 1.04,
      trimSilence: true,
      progressBar: true,
      aiRationale: "Punch zoom with warm color grade.",
      captionBeats: [
        { startSeconds: 0.2, endSeconds: 2.5, text: "First clutch hit", highlightWord: "clutch" },
        { startSeconds: 2.6, endSeconds: 5.0, text: "Zero wasted frames", highlightWord: "frames" },
      ],
    };
    assert.equal(
      formatAiEditBadgeSummary(plan, "VIRAL_HYPE"),
      "VIRAL HYPE • PUNCH ZOOM • APPETIZING WARM • 2 Captions"
    );
    assert.equal(findActiveCaptionBeat([], 1.0), null);
    assert.equal(findActiveCaptionBeat(plan.captionBeats, 3.1)?.text, "Zero wasted frames");
    assert.equal(findActiveCaptionBeat(plan.captionBeats, 99.0)?.text, "First clutch hit");

    const enrichedBundle = formatQueuedShortCopyBundle({ ...makeQueued("q9", "v9", null), editPlan: plan });
    assert.ok(enrichedBundle.includes("AI Edit Preset: VIRAL HYPE • PUNCH ZOOM"));
  });
});
