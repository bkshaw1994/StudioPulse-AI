import assert from "node:assert/strict";
import test from "node:test";
import { buildInstagramReelCaption } from "../src/lib/instagramReelCaption.ts";

test("buildInstagramReelCaption includes title, clean snippet, canonical YouTube URL, and engaging hashtags", () => {
  const caption = buildInstagramReelCaption({
    videoId: "abc123Short",
    title: "Epic Valkyrie Boss Clutch Finish #godofwar",
    url: "https://www.youtube.com/shorts/abc123Short",
    descriptionSnippet: " Insane final phase combo on GMGOW difficulty! #gaming #shorts #godofwar ",
  });

  assert.match(caption, /Epic Valkyrie Boss Clutch Finish/);
  assert.match(caption, /Watch on YouTube: https:\/\/www\.youtube\.com\/shorts\/abc123Short/);
  assert.match(caption, /#godofwar/);
  assert.match(caption, /#gaming/);
  assert.match(caption, /#reels/);
  assert.match(caption, /#instagramreels/);
  assert.ok(caption.length <= 2200);
});

test("buildInstagramReelCaption falls back to canonical URL and clips oversized descriptions", () => {
  const caption = buildInstagramReelCaption({
    videoId: "xyz98765432",
    title: "   ",
    url: "",
    descriptionSnippet: "Highlight clip ".repeat(30),
  });

  assert.match(caption, /Watch this highlight clip!/);
  assert.match(caption, /Watch on YouTube: https:\/\/www\.youtube\.com\/shorts\/xyz98765432/);
  assert.match(caption, /\.\.\./);
  assert.match(caption, /#viralreels/);
});
