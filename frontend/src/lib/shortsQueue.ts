import type { ChannelVideoDto, QueuedShortResponse } from "../types/api";

/** Returns all Long-Form videos ordered newest first. */
export function getLongFormVideos(videos: ChannelVideoDto[]): ChannelVideoDto[] {
  return [...videos]
    .filter((v) => !v.shortVideo)
    .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
}

/** Finds long videos that do not yet have a ready-to-post Short queued. */
export function findUnqueuedLongVideos(
  videos: ChannelVideoDto[],
  queuedShorts: QueuedShortResponse[]
): ChannelVideoDto[] {
  const queuedIds = new Set(queuedShorts.map((q) => q.sourceVideoId));
  return getLongFormVideos(videos).filter((v) => !queuedIds.has(v.videoId));
}

/** A queued item is actually published only when YouTube returned its video URL. */
export function isShortPublishedToYoutube(item: QueuedShortResponse): boolean {
  return Boolean(item.publishedYoutubeUrl?.trim());
}

/** Suggests the next future ISO upload slot for a Short based on existing queued items. */
export function computeNextFutureShortSlotIso(
  queuedShorts: QueuedShortResponse[],
  now: Date = new Date()
): string {
  let latestMs = now.getTime();
  for (const item of queuedShorts) {
    if (item.scheduledFor && item.status !== "POSTED") {
      const parsed = Date.parse(item.scheduledFor);
      if (Number.isFinite(parsed) && parsed > latestMs) {
        latestMs = parsed;
      }
    }
  }
  const next = new Date(latestMs + 48 * 60 * 60 * 1000);
  next.setMinutes(0, 0, 0);
  if (next.getHours() < 18) {
    next.setHours(20);
  }
  return next.toISOString();
}

/** Converts an ISO timestamp into a `datetime-local` input value (YYYY-MM-DDTHH:mm). */
export function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Formats a complete copy-ready production + posting kit for a queued Short. */
export function formatQueuedShortCopyBundle(item: QueuedShortResponse): string {
  const tags = (item.hashtags ?? [])
    .map((h) => `#${h.replace(/^#+/, "")}`)
    .join(" ");
  return [
    `Title: ${item.shortTitle}`,
    `Mode: ${item.cutMode === "MIX" ? "Mix Short (Full Video Summary)" : "Single Highlight Cut"}`,
    `Source Long Video: ${item.sourceVideoTitle} (${item.sourceVideoUrl})`,
    `Cut Range: ${item.clipTimeRange} (${item.clipDurationSeconds}s)`,
    `3s Hook: ${item.hookLine}`,
    `On-Screen Text: ${item.onScreenText}`,
    `9:16 Framing: ${item.verticalCropNotes}`,
    item.scriptBeats ? `Pacing Beats:\n${item.scriptBeats}` : "",
    `Caption:\n${item.shortsCaption}`,
    tags ? `Hashtags: ${tags}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Splits comma/multi-segment cut ranges into normalized individual timestamp slices. */
export function parseClipSegments(clipTimeRange?: string | null): string[] {
  if (!clipTimeRange) return [];
  const matches = [...clipTimeRange.matchAll(/(\d{1,2}:\d{2})\s*[-–—to]+\s*(\d{1,2}:\d{2})/g)];
  if (matches.length === 0) return [clipTimeRange.trim()].filter(Boolean);
  return matches.map((m) => `${m[1]} - ${m[2]}`);
}

/** Parses a `MM:SS - MM:SS` clip time range into start and end seconds. */
export function parseClipTimeRangeSeconds(clipTimeRange?: string | null): {
  startSeconds: number;
  endSeconds: number;
} {
  if (!clipTimeRange) {
    return { startSeconds: 0, endSeconds: 30 };
  }
  const match = clipTimeRange.trim().match(/(\d{1,2}):(\d{2})\s*[-–—to]+\s*(\d{1,2}):(\d{2})/);
  if (!match) {
    return { startSeconds: 0, endSeconds: 30 };
  }
  const startSeconds = Number(match[1]) * 60 + Number(match[2]);
  const rawEnd = Number(match[3]) * 60 + Number(match[4]);
  const endSeconds = rawEnd > startSeconds ? rawEnd : startSeconds + 30;
  return { startSeconds, endSeconds };
}

/** Builds a YouTube embed URL bounded to the queued Short's cut window for instant pre-post preview. */
export function buildShortCutPreviewUrl(videoId: string, clipTimeRange?: string | null): string {
  const { startSeconds, endSeconds } = parseClipTimeRangeSeconds(clipTimeRange);
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?start=${startSeconds}&end=${endSeconds}&autoplay=1&rel=0&modestbranding=1`;
}
