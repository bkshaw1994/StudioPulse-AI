import type { ChannelVideoDto } from "../types/api";

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "your", "you", "are", "was", "have", "how",
  "why", "what", "when", "into", "out", "about", "just", "now", "new", "best", "full", "video", "shorts",
]);

const REELS_DISCOVERY_TAGS = [
  "#reels",
  "#instagramreels",
  "#viralreels",
  "#trending",
  "#explorepage",
  "#youtubeshorts",
];

/** Builds an engaging Instagram Reels caption preserving the canonical YouTube Short link and discovery tags. */
export function buildInstagramReelCaption(
  video: Pick<ChannelVideoDto, "videoId" | "title" | "url" | "descriptionSnippet">
): string {
  const headline = video.title.trim() || "Watch this highlight clip!";
  const rawDescription = (video.descriptionSnippet ?? "").trim();
  const cleanSnippet = rawDescription
    .replace(/#[A-Za-z0-9_]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const clippedSnippet =
    cleanSnippet.length > 220 ? `${cleanSnippet.slice(0, 217).trim()}...` : cleanSnippet;

  const youtubeUrl =
    video.url?.trim() || `https://www.youtube.com/shorts/${encodeURIComponent(video.videoId)}`;

  const parts = [headline];
  if (clippedSnippet && clippedSnippet.toLowerCase() !== headline.toLowerCase()) {
    parts.push(clippedSnippet);
  }
  parts.push(`Watch on YouTube: ${youtubeUrl}`);

  const tagSet = new Set<string>();
  const collectMatches = (text: string) => {
    const matches = text.match(/#([A-Za-z0-9_]{2,32})/g) ?? [];
    for (const raw of matches) {
      if (tagSet.size >= 12) break;
      tagSet.add(`#${raw.slice(1).toLowerCase()}`);
    }
  };
  collectMatches(video.title);
  collectMatches(rawDescription);

  const titleWords = headline.toLowerCase().match(/[a-z0-9]{3,20}/g) ?? [];
  for (const word of titleWords) {
    if (tagSet.size >= 7) break;
    if (!STOP_WORDS.has(word)) {
      tagSet.add(`#${word}`);
    }
  }

  for (const tag of REELS_DISCOVERY_TAGS) {
    if (tagSet.size >= 12) break;
    tagSet.add(tag);
  }

  parts.push(Array.from(tagSet).join(" "));
  const caption = parts.join("\n\n");
  return caption.length > 2200 ? caption.slice(0, 2200) : caption;
}
