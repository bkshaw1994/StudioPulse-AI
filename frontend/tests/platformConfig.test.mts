import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COMMON_TIMEZONES,
  extractYoutubeVideoId,
  formatCompactCount,
  getBeginnerPipelineStageLabel,
  getPlatformUiMeta,
  STUDIO_TONE_PRESETS,
  TIMEZONE_STORAGE_KEY,
} from "../src/lib/platformConfig.ts";

describe("platformConfig helpers", () => {
  it("returns consistent platform UI metadata for YouTube and Instagram", () => {
    const yt = getPlatformUiMeta("youtube");
    assert.equal(yt.platformName, "YouTube");
    assert.equal(yt.shortFormatLabel, "Shorts");
    assert.equal(yt.longFormatLabel, "Long-Form");
    assert.equal(yt.metricTitle, "Views");
    assert.equal(yt.connectHref, "/dashboard");
    assert.ok(yt.beginnerTip.includes("60 characters"));

    const igPlays = getPlatformUiMeta("instagram", true);
    assert.equal(igPlays.platformName, "Instagram");
    assert.equal(igPlays.shortFormatLabel, "Reels");
    assert.equal(igPlays.longFormatLabel, "Feed / Carousel");
    assert.equal(igPlays.metricTitle, "Views");
    assert.equal(igPlays.connectHref, "/youtube-publish#instagram-reels");

    const igInteractions = getPlatformUiMeta("instagram", false);
    assert.equal(igInteractions.metricTitle, "Interactions");
    assert.equal(igInteractions.metricWord, "interactions");
  });

  it("extracts YouTube video IDs across supported URL shapes", () => {
    assert.equal(extractYoutubeVideoId(""), "");
    assert.equal(extractYoutubeVideoId("  dQw4w9WgXcQ  "), "dQw4w9WgXcQ");
    assert.equal(
      extractYoutubeVideoId("https://www.youtube.com/watch?v=abcDEF12345&t=12s"),
      "abcDEF12345"
    );
    assert.equal(
      extractYoutubeVideoId("https://youtube.com/shorts/short99_XY"),
      "short99_XY"
    );
    assert.equal(
      extractYoutubeVideoId("https://youtu.be/beVid-8899"),
      "beVid-8899"
    );
    assert.equal(extractYoutubeVideoId("not a youtube url"), "");
  });

  it("formats compact numeric counters cleanly", () => {
    assert.equal(formatCompactCount(450), "450");
    assert.equal(formatCompactCount(1540), "1.5K");
    assert.equal(formatCompactCount(2_350_000), "2.4M");
    assert.equal(formatCompactCount(Number.NaN), "0");
  });

  it("maps internal pipeline stages to beginner-friendly labels", () => {
    assert.ok(getBeginnerPipelineStageLabel("STAGE:EXTRACTING").includes("Reading"));
    assert.ok(getBeginnerPipelineStageLabel("STAGE:DRAFTING").includes("Writing"));
    assert.ok(getBeginnerPipelineStageLabel("STAGE:SCORING").includes("Checking"));
    assert.equal(getBeginnerPipelineStageLabel("DONE"), "Publishing kit ready!");
    assert.equal(getBeginnerPipelineStageLabel("IDLE"), "Ready to create");
    assert.ok(COMMON_TIMEZONES.length >= 5);
    assert.ok(STUDIO_TONE_PRESETS.length >= 4);
    assert.equal(TIMEZONE_STORAGE_KEY, "studiopulse_timezone");
  });
});
