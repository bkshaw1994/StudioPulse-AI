export type CreatorPlatform = "youtube" | "instagram";

export const TIMEZONE_STORAGE_KEY = "studiopulse_timezone";

export const COMMON_TIMEZONES: readonly { value: string; label: string }[] = [
  { value: "", label: "Browser Local Timezone" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" },
  { value: "America/New_York", label: "America/New_York (ET)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PT)" },
  { value: "Europe/London", label: "Europe/London (UK)" },
  { value: "UTC", label: "UTC" },
];

export const STUDIO_TONE_PRESETS: readonly string[] = [
  "Hype, Entertaining & Gamer-Native",
  "Chill Gameplay & Commentary",
  "Competitive & Meta Breakdown",
  "Funny Highlights & Banter",
  "Authoritative & Engaging",
];

export interface PlatformUiMeta {
  platform: CreatorPlatform;
  platformName: string;
  audienceLabel: string;
  audienceSingular: string;
  longFormatLabel: string;
  shortFormatLabel: string;
  longBadge: string;
  shortBadge: string;
  longSingular: string;
  shortSingular: string;
  metricTitle: string;
  metricWord: string;
  engagementWord: string;
  hookLimitLong: number;
  hookLimitShort: number;
  connectHref: string;
  connectButtonLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  beginnerTip: string;
}

export function getPlatformUiMeta(
  platform: CreatorPlatform,
  usesPlays = true
): PlatformUiMeta {
  if (platform === "instagram") {
    return {
      platform: "instagram",
      platformName: "Instagram",
      audienceLabel: "Followers",
      audienceSingular: "follower",
      longFormatLabel: "Feed / Carousel",
      shortFormatLabel: "Reels",
      longBadge: "FEED",
      shortBadge: "REEL",
      longSingular: "Feed Post",
      shortSingular: "Reel",
      metricTitle: usesPlays ? "Views" : "Interactions",
      metricWord: usesPlays ? "views" : "interactions",
      engagementWord: "likes & comments",
      hookLimitLong: 50,
      hookLimitShort: 50,
      connectHref: "/youtube-publish#instagram-reels",
      connectButtonLabel: "Connect Instagram",
      emptyTitle: "Connect your Instagram account",
      emptyDescription:
        "Link your Instagram Business or Creator profile to compare Reels plays, likes, best posting hours, and cross-post directly.",
      beginnerTip:
        "Keep the first line under 50 characters before adding hashtags so mobile viewers see the hook without tapping 'more'.",
    };
  }

  return {
    platform: "youtube",
    platformName: "YouTube",
    audienceLabel: "Subscribers",
    audienceSingular: "subscriber",
    longFormatLabel: "Long-Form",
    shortFormatLabel: "Shorts",
    longBadge: "LONG",
    shortBadge: "SHORT",
    longSingular: "Long Video",
    shortSingular: "Short",
    metricTitle: "Views",
    metricWord: "views",
    engagementWord: "likes",
    hookLimitLong: 60,
    hookLimitShort: 50,
    connectHref: "/dashboard",
    connectButtonLabel: "Connect YouTube Channel",
    emptyTitle: "Connect your YouTube channel",
    emptyDescription:
      "Add your YouTube @handle or channel link on Creator Home to unlock growth analytics, best upload times, and AI title/Short ideas.",
    beginnerTip:
      "Front-load curiosity in the first 60 characters on Long videos and 50 characters on Shorts so mobile feeds don't cut off your hook.",
  };
}

export function extractYoutubeVideoId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^[A-Za-z0-9_-]{6,15}$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,15})/
  );
  return match?.[1] ?? "";
}

export function formatCompactCount(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1)}M`;
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(1)}K`;
  return String(Math.round(safe));
}

export function getBeginnerPipelineStageLabel(stage: string): string {
  switch (stage) {
    case "STAGE:EXTRACTING":
      return "Reading your video & channel tone...";
    case "STAGE:DRAFTING":
      return "Writing engaging titles, captions & hooks...";
    case "STAGE:SCORING":
      return "Checking readability & engagement score...";
    case "DONE":
      return "Publishing kit ready!";
    default:
      return "Ready to create";
  }
}
