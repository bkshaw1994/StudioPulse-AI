"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Film,
  Heart,
  Instagram,
  Layers,
  Link2,
  Loader2,
  MessageCircle,
  Play,
  RefreshCw,
  Scissors,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Tv,
  Upload,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { PaginationBar } from "@/components/PaginationBar";
import { StudioShell } from "@/components/StudioShell";
import { useAutoRefreshRequest } from "@/hooks/useAutoRefreshRequest";
import {
  DataLoadingState,
  StudioLoadingState,
} from "@/components/LoadingState";
import { api } from "@/lib/api";
import { formatVideoDuration } from "@/lib/formatMetrics";
import { paginateItems } from "@/lib/pagination";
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
  SHORT_EDIT_STYLE_OPTIONS,
  toDatetimeLocalValue,
} from "@/lib/shortsQueue";
import { safeHttpUrl, safeOauthAuthorizeUrl } from "@/lib/safeUrl";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";
import { ChannelVideoDto, InstagramConnectionStatusResponse, QueuedShortResponse, QueuedShortStatus, ShortCutMode, ShortEditStyle, YoutubeConnectionStatusResponse } from "@/types/api";

const AUTO_QUEUE_KEY = "studiopulse_auto_queue_shorts";
const SEEN_LONG_IDS_KEY = "studiopulse_seen_long_video_ids";

interface PostProgressState {
  mode: "file" | "autocut";
  phase: "uploading" | "youtube_upload" | "publishing";
  percent: number | null;
}

export default function ShortsQueuePage() {
  const {
    user,
    channel,
    snapshot,
    aiStatus,
    loading,
    error: workspaceError,
  } = useStudioWorkspace();

  const [queuedShorts, setQueuedShorts] = useState<QueuedShortResponse[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [autoQueueEnabled, setAutoQueueEnabled] = useState(true);
  const [batchCutMode, setBatchCutMode] = useState<ShortCutMode>("SINGLE");
  const [selectedEditStyle, setSelectedEditStyle] = useState<ShortEditStyle>("AUTO");
  const [enhancingId, setEnhancingId] = useState<string | null>(null);
  const [enhancingAll, setEnhancingAll] = useState(false);
  const [enhanceDirection, setEnhanceDirection] = useState("");
  const [previewElapsedSec, setPreviewElapsedSec] = useState(0);
  const [creatingVideoKey, setCreatingVideoKey] = useState<string | null>(null);
  const [syncingBatch, setSyncingBatch] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [postDrawerId, setPostDrawerId] = useState<string | null>(null);
  const [postPrivacy, setPostPrivacy] = useState<"public" | "unlisted" | "private">("public");
  const [postFile, setPostFile] = useState<File | null>(null);
  const [postingId, setPostingId] = useState<string | null>(null);
  const [postProgress, setPostProgress] = useState<PostProgressState | null>(null);
  const [cuttingId, setCuttingId] = useState<string | null>(null);
  const [previewShort, setPreviewShort] = useState<QueuedShortResponse | null>(null);
  const [previewReplayKey, setPreviewReplayKey] = useState(0);
  const [activeMixPart, setActiveMixPart] = useState(0);
  const [showSafeZone, setShowSafeZone] = useState(true);
  const [showOverlayText, setShowOverlayText] = useState(true);
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [autoCutBlobUrl, setAutoCutBlobUrl] = useState<string | null>(null);
  const [loadingClipBlob, setLoadingClipBlob] = useState(false);
  const [youtubeStatus, setYoutubeStatus] = useState<YoutubeConnectionStatusResponse | null>(null);
  const [connectingYoutube, setConnectingYoutube] = useState(false);
  const [instagramStatus, setInstagramStatus] = useState<InstagramConnectionStatusResponse | null>(null);
  const [postingInstagramId, setPostingInstagramId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"ALL" | QueuedShortStatus>("ALL");
  const [longSearch, setLongSearch] = useState("");
  const [longPage, setLongPage] = useState(1);
  const [longPageSize, setLongPageSize] = useState(6);
  const [notice, setNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const autoSyncedRef = useRef(false);

  const error = localError ?? workspaceError;

  useEffect(() => {
    if (!postFile) {
      setLocalVideoUrl(null);
      return;
    }
    const url = URL.createObjectURL(postFile);
    setLocalVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [postFile]);

  // Poll automatically while any Short clip is being cut into 9:16 MP4 on the server
  const hasCuttingClips = useMemo(
    () => queuedShorts.some((item) => item.cutClipStatus === "CUTTING"),
    [queuedShorts]
  );

  useEffect(() => {
    if (!hasCuttingClips) return;
    const timer = window.setInterval(() => {
      void api
        .listQueuedShorts()
        .then((items) => {
          setQueuedShorts(items);
          setPreviewShort((cur) => (cur ? items.find((i) => i.id === cur.id) ?? cur : null));
        })
        .catch(() => {
          // keep current list on transient poll error
        });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [hasCuttingClips]);

  // Load authenticated 9:16 MP4 blob when previewing a Short with a ready cut clip
  useEffect(() => {
    if (!previewShort?.cutClipReady || localVideoUrl) {
      setAutoCutBlobUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    setLoadingClipBlob(true);
    void api
      .fetchCutShortClipBlob(previewShort.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setAutoCutBlobUrl(objectUrl);
      })
      .catch(() => {
        if (active) setAutoCutBlobUrl(null);
      })
      .finally(() => {
        if (active) setLoadingClipBlob(false);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewShort?.id, previewShort?.cutClipReady, localVideoUrl]);

  useEffect(() => {
    if (!user) return;
    try {
      const saved = window.localStorage.getItem(`${AUTO_QUEUE_KEY}:${user.id}`);
      setAutoQueueEnabled(saved !== "0");
    } catch {
      // ignore storage failure
    }
  }, [user]);

  const loadQueue = useCallback(async (silent = false) => {
    if (!silent) setLoadingQueue(true);
    try {
      const [items, ytStatus, igStatus] = await Promise.all([
        api.listQueuedShorts(),
        api.getYoutubePublishStatus().catch(() => null),
        api.getInstagramStatus().catch(() => null),
      ]);
      setQueuedShorts(items);
      if (ytStatus) {
        setYoutubeStatus(ytStatus);
      }
      if (igStatus) {
        setInstagramStatus(igStatus);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to load Shorts Queue");
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  useAutoRefreshRequest((source) => {
    return loadQueue(source === "automatic");
  });

  const handleConnectYoutubeOauth = async () => {
    setLocalError(null);
    setConnectingYoutube(true);
    try {
      const res = await api.getYoutubeOauthAuthorizeUrl();
      const safeUrl = safeOauthAuthorizeUrl(res.authorizeUrl);
      if (!safeUrl) {
        throw new Error("Blocked unexpected OAuth authorize redirect host.");
      }
      window.location.href = safeUrl;
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to start YouTube OAuth flow");
      setConnectingYoutube(false);
    }
  };

  const handlePostToInstagram = async (
    item: QueuedShortResponse,
    mode: "file" | "autocut"
  ) => {
    setLocalError(null);
    if (mode === "file" && !postFile) {
      setLocalError("Choose your rendered MP4/MOV clip first to upload to Instagram Reels.");
      return;
    }
    setPostingInstagramId(item.id);
    setNotice(null);
    setPostProgress(
      mode === "file"
        ? { mode: "file", phase: "uploading", percent: 0 }
        : { mode: "autocut", phase: "publishing", percent: null }
    );
    try {
      const updated = await api.postQueuedShortToInstagram(item.id, {
        videoFile: mode === "file" ? postFile : null,
        useAutoCut: mode === "autocut",
        onUploadProgress:
          mode === "file"
            ? (loaded, total) => {
                const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
                setPostProgress(
                  percent >= 100
                    ? { mode: "file", phase: "publishing", percent: null }
                    : { mode: "file", phase: "uploading", percent }
                );
              }
            : undefined,
      });
      setQueuedShorts((prev) => prev.map((s) => (s.id === item.id ? updated : s)));
      setPreviewShort((cur) => (cur?.id === item.id ? updated : cur));
      setPostDrawerId(null);
      setPostFile(null);
      setNotice(
        updated.publishedInstagramUrl
          ? `Published Reel live to Instagram: ${updated.publishedInstagramUrl}`
          : `Published "${updated.shortTitle}" to Instagram Reels!`
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to publish Short to Instagram Reels");
    } finally {
      setPostingInstagramId(null);
      setPostProgress(null);
    }
  };

  useEffect(() => {
    if (!loading && user) {
      void loadQueue();
    }
  }, [loading, user, loadQueue]);

  const longVideos = useMemo(
    () => getLongFormVideos(snapshot?.videos ?? []),
    [snapshot?.videos]
  );

  const unqueuedLongVideos = useMemo(
    () => findUnqueuedLongVideos(snapshot?.videos ?? [], queuedShorts),
    [snapshot?.videos, queuedShorts]
  );

  // Auto-create a crisp future Short when a brand-new long video upload appears
  useEffect(() => {
    if (!user || !autoQueueEnabled || loadingQueue || !channel || longVideos.length === 0 || autoSyncedRef.current) {
      return;
    }
    autoSyncedRef.current = true;

    let knownIds: string[] = [];
    try {
      const raw = window.localStorage.getItem(`${SEEN_LONG_IDS_KEY}:${user.id}`);
      if (raw) knownIds = JSON.parse(raw) as string[];
    } catch {
      knownIds = [];
    }

    const knownSet = new Set(knownIds);
    const queuedSet = new Set(queuedShorts.map((q) => q.sourceVideoId));
    const newlyUploaded =
      knownSet.size === 0
        ? unqueuedLongVideos.slice(0, 1) // First sync: queue newest long upload automatically
        : longVideos.filter((v) => !knownSet.has(v.videoId) && !queuedSet.has(v.videoId));

    try {
      window.localStorage.setItem(
        `${SEEN_LONG_IDS_KEY}:${user.id}`,
        JSON.stringify(longVideos.map((v) => v.videoId))
      );
    } catch {
      // ignore
    }

    if (newlyUploaded.length === 0) return;

    const slotIso = computeNextFutureShortSlotIso(queuedShorts);
    void api
      .syncNewLongUploads({
        videos: newlyUploaded.map((v) => ({
          videoId: v.videoId,
          title: v.title,
          thumbnailUrl: v.thumbnailUrl,
          durationSeconds: v.durationSeconds ?? 0,
        })),
        tone: channel.defaultTone,
        scheduledForIso: slotIso,
      })
      .then((res) => {
        if (res.createdCount > 0) {
          setQueuedShorts((prev) => [...res.createdShorts, ...prev]);
          setNotice(
            `Auto-created ${res.createdCount} crisp future Short${res.createdCount > 1 ? "s" : ""} from new long upload${res.createdCount > 1 ? "s" : ""}.`
          );
        }
      })
      .catch(() => {
        // Non-blocking background sync
      });
  }, [user, autoQueueEnabled, loadingQueue, channel, longVideos, queuedShorts, unqueuedLongVideos]);

  const toggleAutoQueue = () => {
    if (!user) return;
    const next = !autoQueueEnabled;
    setAutoQueueEnabled(next);
    try {
      window.localStorage.setItem(`${AUTO_QUEUE_KEY}:${user.id}`, next ? "1" : "0");
    } catch {
      // ignore
    }
  };

  const handleCreateForVideo = async (
    video: ChannelVideoDto,
    regenerate = false,
    cutMode: ShortCutMode = "SINGLE"
  ) => {
    setLocalError(null);
    setNotice(null);
    setCreatingVideoKey(`${video.videoId}:${cutMode}`);
    try {
      const nextSlot = computeNextFutureShortSlotIso(queuedShorts);
      const created = await api.createShortFromLongVideo({
        sourceVideoId: video.videoId,
        sourceVideoTitle: video.title,
        sourceThumbnailUrl: video.thumbnailUrl,
        sourceDurationSeconds: video.durationSeconds ?? 0,
        tone: channel?.defaultTone,
        scheduledForIso: nextSlot,
        autoCreated: false,
        regenerate,
        cutMode,
        editStyle: selectedEditStyle,
      });
      setQueuedShorts((prev) => {
        const filtered = prev.filter((item) => item.id !== created.id);
        return [created, ...filtered];
      });
      const modeLabel = cutMode === "MIX" ? "Mix Short Summary" : "Short";
      setNotice(
        `${regenerate ? "Recut" : "Created"} crisp ${modeLabel} "${created.shortTitle}" (${created.clipTimeRange}) — cutting 9:16 video for in-browser preview.`
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to create Short from long video");
    } finally {
      setCreatingVideoKey(null);
    }
  };

  const handleQueueAllMissing = async () => {
    if (unqueuedLongVideos.length === 0) return;
    setLocalError(null);
    setNotice(null);
    setSyncingBatch(true);
    try {
      const slotIso = computeNextFutureShortSlotIso(queuedShorts);
      const res = await api.syncNewLongUploads({
        videos: unqueuedLongVideos.map((v) => ({
          videoId: v.videoId,
          title: v.title,
          thumbnailUrl: v.thumbnailUrl,
          durationSeconds: v.durationSeconds ?? 0,
        })),
        tone: channel?.defaultTone,
        scheduledForIso: slotIso,
        cutMode: batchCutMode,
      });
      if (res.createdCount > 0) {
        setQueuedShorts((prev) => [...res.createdShorts, ...prev]);
        setNotice(
          `Queued ${res.createdCount} crisp future ${batchCutMode === "MIX" ? "Mix Short(s)" : "Short(s)"} from your long videos.`
        );
      } else {
        setNotice("All long videos in this batch already have queued Shorts.");
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Batch queue failed");
    } finally {
      setSyncingBatch(false);
    }
  };

  const handleUpdateShort = async (
    shortId: string,
    payload: Parameters<typeof api.updateQueuedShort>[1]
  ) => {
    setLocalError(null);
    setUpdatingId(shortId);
    try {
      const updated = await api.updateQueuedShort(shortId, payload);
      setQueuedShorts((prev) => prev.map((s) => (s.id === shortId ? updated : s)));
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to update queued Short");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteShort = async (shortId: string) => {
    setLocalError(null);
    setUpdatingId(shortId);
    try {
      await api.deleteQueuedShort(shortId);
      setQueuedShorts((prev) => prev.filter((s) => s.id !== shortId));
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to delete queued Short");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCutClipNow = async (item: QueuedShortResponse, sourceFile?: File | null) => {
    setLocalError(null);
    setNotice(null);
    setCuttingId(item.id);
    try {
      const updated = await api.cutQueuedShortNow(item.id, sourceFile);
      setQueuedShorts((prev) => prev.map((s) => (s.id === item.id ? updated : s)));
      if (previewShort?.id === item.id) {
        setPreviewShort(updated);
      }
      setNotice(`Cut 9:16 vertical MP4 Short ready for "${updated.shortTitle}" (${updated.clipTimeRange}).`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to cut 9:16 MP4 Short");
    } finally {
      setCuttingId(null);
    }
  };

  useEffect(() => {
    setPreviewElapsedSec(0);
    if (!previewShort || autoCutBlobUrl || localVideoUrl) {
      return;
    }
    const maxDur = Math.max(8, previewShort.clipDurationSeconds || 30);
    const timer = window.setInterval(() => {
      setPreviewElapsedSec((prev) => (prev + 0.5 >= maxDur ? 0 : prev + 0.5));
    }, 500);
    return () => window.clearInterval(timer);
  }, [previewShort, previewReplayKey, autoCutBlobUrl, localVideoUrl]);

  const handleEnhanceShort = async (
    item: QueuedShortResponse,
    styleOverride?: ShortEditStyle,
    customDirection?: string
  ) => {
    setLocalError(null);
    setNotice(null);
    setEnhancingId(item.id);
    try {
      const enhanced = await api.enhanceQueuedShort(item.id, {
        editStyle: styleOverride ?? selectedEditStyle,
        regenerateWithAi: true,
        customDirection: customDirection?.trim() || undefined,
      });
      setQueuedShorts((prev) => prev.map((s) => (s.id === item.id ? enhanced : s)));
      if (previewShort?.id === item.id) {
        setPreviewShort(enhanced);
        setPreviewReplayKey((k) => k + 1);
      }
      setNotice(
        `AI enhanced "${enhanced.shortTitle}" (${formatAiEditBadgeSummary(enhanced.editPlan, enhanced.editStyle)})${
          enhanced.cutClipReady ? " and updated the 9:16 MP4!" : "."
        }`
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to AI-enhance Short");
    } finally {
      setEnhancingId(null);
    }
  };

  const handleEnhanceAllShorts = async () => {
    if (queuedShorts.length === 0) return;
    setLocalError(null);
    setNotice(null);
    setEnhancingAll(true);
    try {
      const res = await api.enhanceAllQueuedShorts({
        editStyle: selectedEditStyle,
        regenerateWithAi: true,
      });
      if (res.shorts && res.shorts.length > 0) {
        setQueuedShorts(res.shorts);
        setPreviewShort((cur) => (cur ? res.shorts.find((s) => s.id === cur.id) ?? cur : null));
      }
      setNotice(
        `Upgraded ${res.enhancedPlanCount} Shorts with engaging AI edits (${res.reRenderedClipCount} local MP4 clips re-rendered; ${res.pendingVideoCutCount} queued awaiting initial video cut).`
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Batch AI enhancement failed");
    } finally {
      setEnhancingAll(false);
    }
  };

  const handlePostNow = async (
    item: QueuedShortResponse,
    mode: "mark" | "file" | "autocut"
  ) => {
    setLocalError(null);
    setNotice(null);
    setPostingId(item.id);
    setPostProgress(
      mode === "file"
        ? { mode, phase: "uploading", percent: 0 }
        : mode === "autocut"
        ? { mode, phase: "publishing", percent: null }
        : null
    );
    let pollActive = mode !== "mark";
    let pollTimer: number | null = null;
    const uploadMode = mode === "autocut" ? "autocut" : "file";
    const pollYouTubeProgress = async () => {
      if (!pollActive) return;
      try {
        const progress = await api.getQueuedShortPostProgress(item.id);
        if (!pollActive) return;
        if (progress.status === "UPLOADING" || progress.status === "COMPLETE") {
          setPostProgress({
            mode: uploadMode,
            phase: "youtube_upload",
            percent: progress.percent,
          });
        } else if (progress.status === "FAILED") {
          pollActive = false;
          return;
        }
      } catch (err) {
        if (pollActive) {
          setLocalError(
            err instanceof Error ? err.message : "Could not retrieve YouTube upload progress"
          );
        }
        pollActive = false;
        return;
      }
      if (pollActive) {
        pollTimer = window.setTimeout(() => void pollYouTubeProgress(), 750);
      }
    };
    if (pollActive) {
      pollTimer = window.setTimeout(() => void pollYouTubeProgress(), 250);
    }
    try {
      const updated = await api.postQueuedShortNow(item.id, {
        videoFile: mode === "file" ? postFile : null,
        useAutoCut: mode === "autocut",
        privacyStatus: postPrivacy,
        onUploadProgress:
          mode === "file"
            ? (loaded, total) => {
                const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
                setPostProgress(
                  percent >= 100
                    ? { mode: "file", phase: "publishing", percent: null }
                    : { mode: "file", phase: "uploading", percent }
                );
              }
            : undefined,
      });
      setQueuedShorts((prev) => prev.map((s) => (s.id === item.id ? updated : s)));
      setPostDrawerId(null);
      setPostFile(null);
      if (mode === "mark") {
        try {
          await navigator.clipboard.writeText(formatQueuedShortCopyBundle(updated));
        } catch {
          // clipboard optional
        }
      }
      setNotice(
        updated.publishedYoutubeUrl
          ? `Published Short live to YouTube: ${updated.publishedYoutubeUrl}`
          : mode === "mark"
          ? `Short "${updated.shortTitle}" marked POSTED in StudioPulse only. It was not uploaded to YouTube.`
          : `Short "${updated.shortTitle}" was marked POSTED, but YouTube did not return a published video link.`
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to post Short immediately");
    } finally {
      pollActive = false;
      if (pollTimer != null) window.clearTimeout(pollTimer);
      setPostingId(null);
      setPostProgress(null);
    }
  };

  const filteredQueue = useMemo(() => {
    if (statusFilter === "ALL") return queuedShorts;
    return queuedShorts.filter((s) => s.status === statusFilter);
  }, [queuedShorts, statusFilter]);

  const singleQueuedBySourceVideo = useMemo(() => {
    const map = new Map<string, QueuedShortResponse>();
    for (const q of queuedShorts) {
      if ((q.cutMode ?? "SINGLE") === "SINGLE" && !map.has(q.sourceVideoId)) {
        map.set(q.sourceVideoId, q);
      }
    }
    return map;
  }, [queuedShorts]);

  const mixQueuedBySourceVideo = useMemo(() => {
    const map = new Map<string, QueuedShortResponse>();
    for (const q of queuedShorts) {
      if (q.cutMode === "MIX" && !map.has(q.sourceVideoId)) {
        map.set(q.sourceVideoId, q);
      }
    }
    return map;
  }, [queuedShorts]);

  const filteredLongVideos = useMemo(() => {
    const q = longSearch.trim().toLowerCase();
    if (!q) return longVideos;
    return longVideos.filter((v) => v.title.toLowerCase().includes(q));
  }, [longVideos, longSearch]);

  useEffect(() => {
    setLongPage(1);
  }, [longSearch, longVideos.length]);

  const pagedLong = useMemo(
    () => paginateItems(filteredLongVideos, longPage, longPageSize),
    [filteredLongVideos, longPage, longPageSize]
  );

  if (loading) {
    return <StudioLoadingState />;
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Shorts Queue (Long-to-Short Creator)"
      pageSubtitle={
        channel
          ? `${snapshot?.channelTitle || channel.title} • Auto-cut crisp future Shorts from long uploads`
          : "Long-to-Short Future Queue"
      }
      headerActions={
        channel ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleAutoQueue}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                autoQueueEnabled
                  ? "border-studio-emerald/45 bg-studio-emerald/15 text-studio-emerald"
                  : "border-studio-border bg-studio-bg text-studio-muted"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              Auto-Create on Upload: {autoQueueEnabled ? "ON" : "OFF"}
            </button>
            {youtubeStatus?.connected ? (
              <Link
                href="/youtube-publish"
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-emerald/40 bg-studio-emerald/15 px-3 py-1.5 text-xs font-semibold text-studio-emerald"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                YouTube Upload Ready
              </Link>
            ) : youtubeStatus?.oauthConfigured ? (
              <button
                type="button"
                disabled={connectingYoutube}
                onClick={() => void handleConnectYoutubeOauth()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-accent/45 bg-studio-accent/15 px-3 py-1.5 text-xs font-semibold text-studio-accent hover:bg-studio-accent/25 disabled:opacity-50"
              >
                {connectingYoutube ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                Connect YouTube to Upload
              </button>
            ) : (
              <Link
                href="/youtube-publish"
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-amber/40 bg-studio-amber/15 px-3 py-1.5 text-xs font-semibold text-studio-amber hover:bg-studio-amber/25"
              >
                <Link2 className="h-3.5 w-3.5" />
                Setup YouTube OAuth
              </Link>
            )}
          </div>
        ) : undefined
      }
    >
      <main className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-studio-emerald/40 bg-studio-emerald/10 px-4 py-3 text-xs text-studio-emerald">
            <span className="inline-flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {notice}
            </span>
          </div>
        )}

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
            <span>{error}</span>
            {(error.toLowerCase().includes("oauth") || error.toLowerCase().includes("not connected")) && (
              <div className="flex items-center gap-2">
                {youtubeStatus?.oauthConfigured && (
                  <button
                    type="button"
                    disabled={connectingYoutube}
                    onClick={() => void handleConnectYoutubeOauth()}
                    className="inline-flex items-center gap-1 rounded-lg bg-studio-accent px-2.5 py-1 text-[11px] font-semibold text-studio-accent-ink hover:opacity-90"
                  >
                    <Link2 className="h-3 w-3" />
                    Connect YouTube Now
                  </button>
                )}
                <Link
                  href="/youtube-publish"
                  className="inline-flex items-center gap-1 rounded-lg border border-studio-rose/40 bg-studio-surface px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:border-studio-accent"
                >
                  Open Direct Publish (Beta) <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            )}
          </div>
        )}

        {postProgress && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-studio-emerald/35 bg-studio-emerald/5 px-4 py-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-studio-ink">
                {postProgress.phase === "uploading"
                  ? "Uploading clip to StudioPulse"
                  : postProgress.phase === "youtube_upload"
                  ? "Uploading video to YouTube"
                  : postProgress.mode === "autocut"
                  ? "Preparing auto-cut clip for YouTube..."
                  : "Clip sent. Publishing to YouTube..."}
              </span>
              {postProgress.percent != null && (
                <span className="font-mono font-semibold tabular-nums text-studio-emerald">
                  {postProgress.percent}%
                </span>
              )}
            </div>
            <progress
              aria-label="Short upload progress"
              max={100}
              value={postProgress.percent ?? undefined}
              className="h-2 w-full accent-emerald-500"
            />
            <p className="text-[11px] text-studio-muted">
              {postProgress.phase === "uploading"
                ? "Percentage shows the clip transfer from your browser to StudioPulse."
                : postProgress.phase === "youtube_upload"
                ? "Percentage shows video bytes sent to YouTube; completion is confirmed when YouTube responds."
                : "Waiting for the YouTube upload to start or finish processing."}
            </p>
          </div>
        )}

        {!channel ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface p-10 text-center space-y-3">
            <Tv className="h-8 w-8 text-studio-accent mx-auto" />
            <h2 className="text-base font-bold text-studio-ink">Connect Your Channel First</h2>
            <p className="text-xs text-studio-muted">
              Connect your YouTube channel so StudioPulse can turn new and existing long videos into crisp future Shorts.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink"
            >
              Go to Channel Studio
            </Link>
          </div>
        ) : (
          <>
            {/* Section 1: Future Shorts Ready to Post */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-studio-ink inline-flex items-center gap-2">
                      <Scissors className="h-4 w-4 text-studio-rose" />
                      Ready-to-Post Future Shorts ({filteredQueue.length})
                    </h2>
                    {instagramStatus?.connected &&
                      instagramStatus.connectedUsername &&
                      instagramStatus.connectedUsername !== "instagram_creator" && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/40 bg-fuchsia-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-fuchsia-200">
                          <Instagram className="h-3 w-3" />
                          @{instagramStatus.connectedUsername.replace(/^@/, "")}
                        </span>
                      )}
                  </div>
                  <p className="text-xs text-studio-muted">
                    Crisp 15–45s vertical cuts built from your long videos with AI zoom motion, appetizing color pop, kinetic captions &amp; #shorts metadata.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="AI Edit Style Preset"
                    value={selectedEditStyle}
                    onChange={(e) => setSelectedEditStyle(e.target.value as ShortEditStyle)}
                    className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs font-medium text-studio-ink"
                  >
                    {SHORT_EDIT_STYLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        AI Style: {opt.label}
                      </option>
                    ))}
                  </select>
                  {queuedShorts.length > 0 && (
                    <button
                      type="button"
                      disabled={enhancingAll}
                      onClick={() => void handleEnhanceAllShorts()}
                      title="Upgrade all queued Shorts with AI motion zoom, appetizing color grade, kinetic captions & mastered audio"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-studio-accent to-studio-pulse px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50"
                    >
                      {enhancingAll ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5" />
                      )}
                      AI Enhance All ({queuedShorts.length})
                    </button>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                  {(["ALL", "SCHEDULED", "READY", "POSTED"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStatusFilter(tab)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        statusFilter === tab
                          ? "border-studio-accent bg-studio-accent/15 text-studio-ink"
                          : "border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      {tab === "ALL" ? "All" : tab.charAt(0) + tab.slice(1).toLowerCase()}
                    </button>
                  ))}
                  </div>
                </div>
              </div>

              {loadingQueue ? (
                <DataLoadingState label="Loading your Shorts queue..." />
              ) : filteredQueue.length === 0 ? (
                <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg p-8 text-center text-xs text-studio-muted">
                  No Shorts in this filter yet. Pick any Long Video below to generate a crisp future Short!
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {filteredQueue.map((item) => {
                    const sourceVideo = longVideos.find((v) => v.videoId === item.sourceVideoId);
                    const busy =
                      updatingId === item.id ||
                      creatingVideoKey?.startsWith(`${item.sourceVideoId}:`) === true;
                    const segments =
                      item.clipSegments && item.clipSegments.length > 0
                        ? item.clipSegments
                        : parseClipSegments(item.clipTimeRange);

                    return (
                      <article
                        key={item.id}
                        className="rounded-2xl border border-studio-border bg-studio-bg p-4 flex flex-col sm:flex-row gap-4"
                      >
                        {/* 9:16 Vertical Short Preview Card */}
                        <div className="w-full sm:w-36 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewShort(item);
                              setPreviewReplayKey((k) => k + 1);
                            }}
                            title="Preview Short before posting"
                            className="group relative aspect-[9/16] w-full overflow-hidden rounded-xl border border-studio-border bg-studio-surface text-left hover:border-studio-accent transition"
                          >
                            {item.sourceThumbnailUrl && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.sourceThumbnailUrl}
                                alt={item.shortTitle}
                                className="h-full w-full object-cover scale-125 brightness-75 group-hover:brightness-90 transition"
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/45 p-2.5 flex flex-col justify-between">
                              <div className="flex items-center justify-between gap-1">
                                <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                  {item.clipDurationSeconds}s
                                </span>
                                <span className="rounded bg-studio-emerald/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-black">
                                  {item.crispScore}/100
                                </span>
                              </div>
                              <div className="flex flex-col items-center gap-1.5 text-center">
                                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-black shadow group-hover:scale-110 transition">
                                  <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                                </span>
                                <p className="rounded bg-white/95 px-1.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-black leading-tight">
                                  {item.onScreenText}
                                </p>
                              </div>
                              <p className="font-mono text-[10px] text-white/90 text-center">
                                {item.clipTimeRange}
                              </p>
                            </div>
                            <div
                              className="absolute inset-x-0 bottom-0 h-1 bg-black/40"
                              aria-hidden="true"
                            >
                              <div
                                className="h-full w-2/3"
                                style={{ backgroundColor: item.editPlan?.accentColorHex || "#00EAFF" }}
                              />
                            </div>
                          </button>
                        </div>

                        {/* Short Copy, Cut Notes & Schedule Controls */}
                        <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    isShortPublishedToYoutube(item)
                                      ? "bg-studio-emerald/15 text-studio-emerald"
                                      : item.status === "POSTED"
                                      ? "bg-studio-amber/15 text-studio-amber"
                                      : item.status === "SCHEDULED"
                                      ? "bg-studio-pulse/15 text-studio-pulse"
                                      : "bg-studio-amber/15 text-studio-amber"
                                  }`}
                                >
                                  {isShortPublishedToYoutube(item)
                                    ? "LIVE ON YOUTUBE"
                                    : item.status === "POSTED"
                                    ? "MARKED POSTED"
                                    : item.status}
                                </span>
                                {item.cutMode === "MIX" ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-studio-accent/45 bg-studio-accent/15 px-2 py-0.5 text-[10px] font-bold text-studio-accent">
                                    <Layers className="h-2.5 w-2.5" />
                                    Mix Short ({segments.length} Parts)
                                  </span>
                                ) : (
                                  <span className="rounded-full border border-studio-border bg-studio-surface px-2 py-0.5 text-[10px] font-medium text-studio-muted">
                                    Single Clip
                                  </span>
                                )}
                                {item.autoCreated && (
                                  <span className="rounded-full border border-studio-accent/35 bg-studio-accent/10 px-2 py-0.5 text-[10px] font-semibold text-studio-accent">
                                    Auto-Created
                                  </span>
                                )}
                                {item.cutClipReady ? (
                                  <span className="rounded-full border border-studio-emerald/40 bg-studio-emerald/15 px-2 py-0.5 text-[10px] font-bold text-studio-emerald">
                                    9:16 MP4 Cut Ready
                                  </span>
                                ) : item.cutClipStatus === "CUTTING" || cuttingId === item.id ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-studio-pulse/40 bg-studio-pulse/15 px-2 py-0.5 text-[10px] font-semibold text-studio-pulse">
                                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                    Cutting 9:16 MP4...
                                  </span>
                                ) : item.cutClipStatus === "FAILED" ? (
                                  <span
                                    title={item.cutClipError || "Cut failed"}
                                    className="rounded-full border border-studio-rose/40 bg-studio-rose/10 px-2 py-0.5 text-[10px] font-semibold text-studio-rose"
                                  >
                                    Cut Failed
                                  </span>
                                ) : null}
                                <span className="font-mono text-[10px] text-studio-muted">
                                  {item.shortTitle.length}/50ch
                                </span>
                              </div>

                              <CopyButton text={formatQueuedShortCopyBundle(item)} label="Copy Short Kit" />
                            </div>

                            <h3 className="text-sm font-bold text-studio-ink">{item.shortTitle}</h3>

                            {segments.length > 1 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] font-semibold text-studio-accent uppercase tracking-wide">
                                  Stitched Parts:
                                </span>
                                {segments.map((seg, idx) => (
                                  <span
                                    key={`${item.id}-seg-${idx}`}
                                    className="rounded-md border border-studio-border bg-studio-surface px-1.5 py-0.5 font-mono text-[10px] text-studio-ink"
                                  >
                                    Part {idx + 1}: {seg}
                                  </span>
                                ))}
                              </div>
                            )}

                            <p className="text-xs text-studio-pulse">
                              <strong>3s Hook:</strong> {item.hookLine}
                            </p>

                            <p className="text-[11px] text-studio-muted">
                              <strong>9:16 Crop:</strong> {item.verticalCropNotes}
                            </p>

                            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-studio-accent/25 bg-studio-accent/5 px-2.5 py-1.5 text-[11px]">
                              <Wand2 className="h-3.5 w-3.5 shrink-0 text-studio-accent" />
                              <span className="font-semibold text-studio-ink">
                                {formatAiEditBadgeSummary(item.editPlan, item.editStyle)}
                              </span>
                            </div>

                            {item.scriptBeats && (
                              <pre className="rounded-lg border border-studio-border bg-studio-surface p-2 text-[11px] font-mono text-studio-muted whitespace-pre-wrap leading-relaxed">
                                {item.scriptBeats}
                              </pre>
                            )}

                            <p className="text-xs text-studio-ink/90 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5">
                              {item.shortsCaption}
                            </p>

                            <p className="text-[11px] text-studio-muted truncate">
                              From:{" "}
                              <Link
                                href={`/videos/${item.sourceVideoId}`}
                                className="text-studio-accent hover:underline font-medium"
                              >
                                {item.sourceVideoTitle}
                              </Link>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-studio-border pt-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex items-center gap-1 text-[11px] text-studio-muted">
                                <Calendar className="h-3.5 w-3.5" />
                                <input
                                  type="datetime-local"
                                  disabled={busy}
                                  value={toDatetimeLocalValue(item.scheduledFor)}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const iso = val ? new Date(val).toISOString() : "";
                                    void handleUpdateShort(item.id, {
                                      scheduledForIso: iso,
                                      status: iso ? "SCHEDULED" : "READY",
                                    });
                                  }}
                                  className="rounded-lg border border-studio-border bg-studio-surface px-2 py-1 text-[11px] text-studio-ink"
                                />
                              </label>

                              <select
                                aria-label="Short queue status"
                                disabled={busy}
                                value={item.status}
                                onChange={(e) =>
                                  void handleUpdateShort(item.id, { status: e.target.value })
                                }
                                className="rounded-lg border border-studio-border bg-studio-surface px-2 py-1 text-[11px] text-studio-ink"
                              >
                                <option value="READY">Ready</option>
                                <option value="SCHEDULED">Scheduled</option>
                                <option value="POSTED">Posted</option>
                              </select>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewShort(item);
                                  setActiveMixPart(0);
                                  setPreviewReplayKey((k) => k + 1);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-studio-pulse/45 bg-studio-pulse/10 px-2.5 py-1 text-[11px] font-semibold text-studio-pulse hover:bg-studio-pulse/20"
                              >
                                <Eye className="h-3 w-3" />
                                Preview Short
                              </button>
                              <button
                                type="button"
                                disabled={busy || enhancingId === item.id || enhancingAll || cuttingId === item.id}
                                onClick={() => void handleEnhanceShort(item)}
                                title="Upgrade this Short with Gemini AI captions, appetizing color pop, zoom motion & broadcast audio"
                                className="inline-flex items-center gap-1 rounded-lg border border-studio-accent/50 bg-studio-accent/15 px-2.5 py-1 text-[11px] font-semibold text-studio-accent hover:bg-studio-accent/25 disabled:opacity-50"
                              >
                                {enhancingId === item.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Wand2 className="h-3 w-3" />
                                )}
                                AI Enhance Edit
                              </button>
                              <button
                                type="button"
                                disabled={busy || cuttingId === item.id || postingId === item.id}
                                onClick={() => void handleCutClipNow(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 text-[11px] font-medium text-studio-ink hover:border-studio-accent disabled:opacity-50"
                              >
                                {cuttingId === item.id || item.cutClipStatus === "CUTTING" ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Scissors className="h-3 w-3" />
                                )}
                                {item.cutClipReady ? "Re-Cut MP4" : "Cut Video Now"}
                              </button>
                              <label
                                title="Upload your original long video MP4/MOV to auto-cut into a 9:16 Short in your browser preview"
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 text-[11px] font-medium text-studio-ink hover:border-studio-accent"
                              >
                                <Upload className="h-3 w-3 text-studio-accent" />
                                Cut Local File
                                <input
                                  type="file"
                                  accept="video/mp4,video/quicktime,video/webm,video/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = "";
                                    if (file) {
                                      void handleCutClipNow(item, file);
                                    }
                                  }}
                                />
                              </label>
                              {item.publishedYoutubeUrl && (
                                <a
                                  href={item.publishedYoutubeUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-studio-emerald/45 bg-studio-emerald/15 px-2.5 py-1 text-[11px] font-semibold text-studio-emerald hover:bg-studio-emerald/25"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  Live Short
                                </a>
                              )}
                              {item.publishedInstagramUrl && (
                                <a
                                  href={item.publishedInstagramUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-500/45 bg-fuchsia-500/15 px-2.5 py-1 text-[11px] font-semibold text-fuchsia-300 hover:bg-fuchsia-500/25"
                                >
                                  <Instagram className="h-3 w-3" />
                                  Live Reel
                                </a>
                              )}
                              {(!isShortPublishedToYoutube(item) || !item.publishedInstagramUrl) && (
                                <button
                                  type="button"
                                  disabled={busy || postingId === item.id || postingInstagramId === item.id}
                                  onClick={() => {
                                    setPostFile(null);
                                    setPostDrawerId((cur) => (cur === item.id ? null : item.id));
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-studio-emerald px-2.5 py-1 text-[11px] font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                                >
                                  {postingId === item.id || postingInstagramId === item.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Send className="h-3 w-3" />
                                  )}
                                  Post Options
                                </button>
                              )}
                              {sourceVideo && (
                                <button
                                  type="button"
                                  disabled={busy || postingId === item.id}
                                  onClick={() => void handleCreateForVideo(sourceVideo, true)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 text-[11px] font-medium text-studio-ink hover:border-studio-accent disabled:opacity-50"
                                >
                                  <RefreshCw className={`h-3 w-3 ${busy ? "animate-spin" : ""}`} />
                                  Recut Crisper
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy || postingId === item.id}
                                onClick={() => void handleDeleteShort(item.id)}
                                title="Delete queued Short"
                                className="inline-flex items-center justify-center rounded-lg border border-studio-border bg-studio-surface p-1.5 text-studio-muted hover:border-studio-rose/50 hover:text-studio-rose disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {postDrawerId === item.id && (
                            <div className="rounded-xl border border-studio-emerald/35 bg-studio-surface p-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-studio-ink">
                                  Publish this Short or prepare it for manual upload
                                </span>
                                <div className="flex flex-wrap items-center gap-2">
                                  {youtubeStatus && !youtubeStatus.connected && (
                                    youtubeStatus.oauthConfigured ? (
                                      <button
                                        type="button"
                                        disabled={connectingYoutube}
                                        onClick={() => void handleConnectYoutubeOauth()}
                                        className="inline-flex items-center gap-1 rounded-lg border border-studio-accent/45 bg-studio-accent/15 px-2 py-0.5 text-[11px] font-semibold text-studio-accent hover:bg-studio-accent/25"
                                      >
                                        <Link2 className="h-3 w-3" />
                                        Connect YouTube OAuth
                                      </button>
                                    ) : (
                                      <Link
                                        href="/youtube-publish"
                                        className="inline-flex items-center gap-1 rounded-lg border border-studio-amber/40 bg-studio-amber/15 px-2 py-0.5 text-[11px] font-semibold text-studio-amber hover:bg-studio-amber/25"
                                      >
                                        <Link2 className="h-3 w-3" />
                                        Setup YouTube OAuth (Beta)
                                      </Link>
                                    )
                                  )}
                                  <a
                                    href="https://studio.youtube.com"
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-studio-accent hover:underline"
                                  >
                                    YouTube Studio <ExternalLink className="h-3 w-3" />
                                  </a>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewShort(item);
                                    setPreviewReplayKey((k) => k + 1);
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-pulse/45 bg-studio-pulse/10 px-3 py-1.5 text-[11px] font-semibold text-studio-pulse hover:bg-studio-pulse/20"
                                >
                                  <Eye className="h-3 w-3" />
                                  Preview Short First
                                </button>
                                {item.cutClipReady && (
                                  <>
                                    {!isShortPublishedToYoutube(item) && (
                                      <button
                                        type="button"
                                        disabled={postingId === item.id || !youtubeStatus?.connected}
                                        onClick={() => void handlePostNow(item, "autocut")}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-studio-emerald px-3 py-1.5 text-[11px] font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                                      >
                                        <Upload className="h-3 w-3" />
                                        Publish Auto-Cut 9:16 MP4 to YouTube
                                      </button>
                                    )}
                                    {!item.publishedInstagramUrl && (
                                      <button
                                        type="button"
                                        disabled={postingInstagramId === item.id || !instagramStatus?.connected}
                                        onClick={() => void handlePostToInstagram(item, "autocut")}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                                      >
                                        {postingInstagramId === item.id ? (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        ) : (
                                          <Instagram className="h-3 w-3" />
                                        )}
                                        Publish Auto-Cut MP4 to Instagram Reels
                                      </button>
                                    )}
                                  </>
                                )}
                                {!instagramStatus?.connected && (
                                  <Link
                                    href="/youtube-publish#instagram-reels"
                                    className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-500/45 bg-fuchsia-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25"
                                  >
                                    <Instagram className="h-3 w-3" />
                                    Setup Instagram Reels (Direct Publish)
                                  </Link>
                                )}
                                <button
                                  type="button"
                                  disabled={postingId === item.id}
                                  onClick={() => void handlePostNow(item, "mark")}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-studio-accent px-3 py-1.5 text-[11px] font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                                >
                                  <Send className="h-3 w-3" />
                                  Copy Kit &amp; Mark as Posted (No YouTube Upload)
                                </button>
                              </div>

                              <div className="border-t border-studio-border pt-2 space-y-2">
                                <p className="text-[11px] text-studio-muted">
                                  Or attach your own clip (MP4/MOV) to upload directly to YouTube (requires YouTube OAuth):
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="file"
                                    accept="video/mp4,video/quicktime,video/webm,video/*"
                                    onChange={(e) => setPostFile(e.target.files?.[0] ?? null)}
                                    className="text-[11px] text-studio-muted file:mr-2 file:rounded-lg file:border file:border-studio-border file:bg-studio-bg file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-studio-ink"
                                  />
                                  <select
                                    aria-label="YouTube upload privacy"
                                    value={postPrivacy}
                                    onChange={(e) =>
                                      setPostPrivacy(e.target.value as "public" | "unlisted" | "private")
                                    }
                                    className="rounded-lg border border-studio-border bg-studio-bg px-2 py-1 text-[11px] text-studio-ink"
                                  >
                                    <option value="public">Public</option>
                                    <option value="unlisted">Unlisted</option>
                                    <option value="private">Private</option>
                                  </select>
                                  <button
                                    type="button"
                                    disabled={!postFile || postingId === item.id || !youtubeStatus?.connected}
                                    onClick={() => void handlePostNow(item, "file")}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-studio-emerald px-3 py-1.5 text-[11px] font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                                  >
                                    {postingId === item.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Upload className="h-3 w-3" />
                                    )}
                                    Upload &amp; Publish to YouTube
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!postFile || postingInstagramId === item.id || !instagramStatus?.connected}
                                    onClick={() => void handlePostToInstagram(item, "file")}
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                                  >
                                    {postingInstagramId === item.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Instagram className="h-3 w-3" />
                                    )}
                                    Upload &amp; Publish to Instagram Reels
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 2: All Long Videos — One-Click Crisp Short Option */}
            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-studio-ink inline-flex items-center gap-2">
                    <Film className="h-4 w-4 text-studio-accent" />
                    All Long Videos ({longVideos.length}) &mdash; Create Future Shorts
                  </h2>
                  <p className="text-xs text-studio-muted">
                    Every long video on your channel has an instant option to carve a crisp future Short.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="flex flex-wrap sm:inline-flex w-full sm:w-auto rounded-xl border border-studio-border bg-studio-bg p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setBatchCutMode("SINGLE")}
                      className={`flex-1 sm:flex-none rounded-lg px-2.5 py-1 font-medium transition ${
                        batchCutMode === "SINGLE"
                          ? "bg-studio-accent text-studio-accent-ink"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      Single Moment
                    </button>
                    <button
                      type="button"
                      onClick={() => setBatchCutMode("MIX")}
                      className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
                        batchCutMode === "MIX"
                          ? "bg-studio-pulse text-white"
                          : "text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      <Layers className="h-3 w-3" />
                      Mix Highlights (1–1.5m)
                    </button>
                  </div>

                  <div className="relative w-full sm:w-auto">
                    <Search className="h-3.5 w-3.5 text-studio-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={longSearch}
                      onChange={(e) => setLongSearch(e.target.value)}
                      placeholder="Filter long videos..."
                      className="rounded-xl border border-studio-border bg-studio-bg pl-8 pr-3 py-1.5 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                    />
                  </div>

                  {unqueuedLongVideos.length > 0 && (
                    <button
                      type="button"
                      disabled={syncingBatch}
                      onClick={handleQueueAllMissing}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-3.5 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                    >
                      {syncingBatch ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      Queue Next {Math.min(5, unqueuedLongVideos.length)} as{" "}
                      {batchCutMode === "MIX" ? "Mix Short" : "Single Short"}
                    </button>
                  )}
                </div>
              </div>

              {pagedLong.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg p-6 text-center text-xs text-studio-muted">
                  No matching long-form videos found.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {pagedLong.items.map((video) => {
                    const existingSingle = singleQueuedBySourceVideo.get(video.videoId);
                    const existingMix = mixQueuedBySourceVideo.get(video.videoId);
                    const creatingSingle = creatingVideoKey === `${video.videoId}:SINGLE`;
                    const creatingMix = creatingVideoKey === `${video.videoId}:MIX`;

                    return (
                      <div
                        key={video.videoId}
                        className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-studio-border bg-studio-bg p-3.5"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {video.thumbnailUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={video.thumbnailUrl}
                              alt={video.title}
                              className="h-14 w-24 shrink-0 rounded-lg border border-studio-border object-cover"
                            />
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-studio-muted">
                              <span className="rounded bg-studio-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-studio-accent">
                                LONG VIDEO
                              </span>
                              <span>{video.publishedAt ? video.publishedAt.slice(0, 10) : "—"}</span>
                              {(video.durationSeconds ?? 0) > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {formatVideoDuration(video.durationSeconds)}
                                </span>
                              )}
                              <span>{video.views.toLocaleString()} views</span>
                              {existingSingle && (
                                <span className="rounded-full bg-studio-emerald/15 px-2 py-0.5 text-[10px] font-semibold text-studio-emerald">
                                  Single Queued ({existingSingle.clipTimeRange})
                                </span>
                              )}
                              {existingMix && (
                                <span className="rounded-full bg-studio-pulse/15 px-2 py-0.5 text-[10px] font-semibold text-studio-pulse">
                                  Mix Short Queued ({existingMix.clipSegments?.length || 3} Parts)
                                </span>
                              )}
                            </div>

                            <Link
                              href={`/videos/${video.videoId}`}
                              className="block text-sm font-semibold text-studio-ink line-clamp-1 hover:text-studio-accent"
                            >
                              {video.title}
                            </Link>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <a
                            href={video.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5 text-xs text-studio-muted hover:text-studio-ink"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Watch
                          </a>
                          <button
                            type="button"
                            disabled={creatingSingle || creatingMix}
                            onClick={() => void handleCreateForVideo(video, Boolean(existingSingle), "SINGLE")}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-studio-accent px-3 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                          >
                            {creatingSingle ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Scissors className="h-3.5 w-3.5" />
                            )}
                            {existingSingle ? "Regenerate Single" : "Create Future Short"}
                          </button>
                          <button
                            type="button"
                            disabled={creatingSingle || creatingMix}
                            onClick={() => void handleCreateForVideo(video, Boolean(existingMix), "MIX")}
                            title="Cut and stitch only the top highlight areas (1 to 1.5 mins total, skipping intro/filler) into one Mix Short"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-studio-pulse/45 bg-studio-pulse/15 px-3 py-1.5 text-xs font-semibold text-studio-pulse hover:bg-studio-pulse/25 disabled:opacity-50"
                          >
                            {creatingMix ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Layers className="h-3.5 w-3.5" />
                            )}
                            {existingMix ? "Regenerate Mix Short" : "Mix Highlights (1–1.5m)"}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <PaginationBar
                    page={pagedLong.page}
                    totalPages={pagedLong.totalPages}
                    totalItems={pagedLong.totalItems}
                    startIndex={pagedLong.startIndex}
                    endIndex={pagedLong.endIndex}
                    pageSize={pagedLong.pageSize}
                    pageSizeOptions={[6, 10, 20]}
                    onPageChange={setLongPage}
                    onPageSizeChange={(next) => {
                      setLongPageSize(next);
                      setLongPage(1);
                    }}
                  />
                </div>
              )}
            </section>
          </>
        )}

        {/* Pre-Post 9:16 Vertical Short Preview Modal */}
        {previewShort && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Short preview: ${previewShort.shortTitle}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6 shadow-2xl space-y-5">
              <div className="flex items-start justify-between gap-3 border-b border-studio-border pb-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-rose/35 bg-studio-rose/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-studio-rose">
                    <Scissors className="h-3 w-3" />
                    Pre-Post Vertical Short Preview &bull; {previewShort.clipTimeRange} ({previewShort.clipDurationSeconds}s)
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-studio-ink">
                    {previewShort.shortTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewShort(null)}
                  aria-label="Close Short preview"
                  className="rounded-lg border border-studio-border bg-studio-bg p-1.5 text-studio-muted hover:text-studio-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid gap-6 md:grid-cols-[290px_1fr] items-start">
                {/* 9:16 Vertical Phone Player Mockup */}
                <div className="mx-auto w-[270px] sm:w-[290px] space-y-2.5">
                  <div className="relative aspect-[9/16] w-full overflow-hidden rounded-[24px] border-2 border-studio-border bg-black shadow-xl">
                    {localVideoUrl || autoCutBlobUrl ? (
                      <video
                        key={localVideoUrl || autoCutBlobUrl}
                        src={localVideoUrl || autoCutBlobUrl || undefined}
                        controls
                        controlsList="nodownload noplaybackrate"
                        disablePictureInPicture
                        onContextMenu={(e) => e.preventDefault()}
                        autoPlay
                        loop
                        playsInline
                        className="h-full w-full object-cover"
                      />
                    ) : loadingClipBlob ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-white">
                        <Loader2 className="h-6 w-6 animate-spin" />
                        <span className="text-xs">Loading cut 9:16 MP4...</span>
                      </div>
                    ) : (
                      <iframe
                        key={`${previewShort.id}-${activeMixPart}-${previewReplayKey}`}
                        src={buildShortCutPreviewUrl(
                          previewShort.sourceVideoId,
                          (previewShort.clipSegments && previewShort.clipSegments[activeMixPart]) ||
                            previewShort.clipTimeRange
                        )}
                        title={`Preview ${previewShort.shortTitle}`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="h-full w-full border-0"
                      />
                    )}

                    {/* Top On-Screen Text & Live Kinetic Caption Overlay Preview (hidden if already burned into auto-cut MP4) */}
                    {showOverlayText && !autoCutBlobUrl && (
                      <>
                        <div className="pointer-events-none absolute inset-x-4 top-8 text-center">
                          <span
                            className="inline-block rounded-lg bg-black/80 px-3 py-1 text-xs font-extrabold uppercase tracking-wide shadow border"
                            style={{
                              color: previewShort.editPlan?.accentColorHex || "#00EAFF",
                              borderColor: `${previewShort.editPlan?.accentColorHex || "#00EAFF"}66`,
                            }}
                          >
                            {previewShort.editPlan?.hookBannerText || previewShort.onScreenText}
                          </span>
                        </div>
                        {(() => {
                          const liveBeat = findActiveCaptionBeat(
                            previewShort.editPlan?.captionBeats,
                            previewElapsedSec
                          );
                          if (!liveBeat) return null;
                          return (
                            <div className="pointer-events-none absolute inset-x-4 bottom-24 text-center">
                              <span className="inline-block rounded-lg bg-black/75 px-3 py-1.5 text-sm font-black uppercase tracking-tight text-white shadow-lg">
                                {liveBeat.text}
                              </span>
                            </div>
                          );
                        })()}
                      </>
                    )}

                    {/* YouTube Shorts Player Safe-Zone Overlay */}
                    {showSafeZone && (
                      <div className="pointer-events-none absolute inset-0 flex flex-col justify-end p-3">
                        <div className="flex items-end justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1 rounded-xl bg-black/55 p-2 text-white backdrop-blur-xs">
                            <p className="text-[10px] font-semibold opacity-80">
                              {snapshot?.channelTitle || channel?.title || "@channel"}
                            </p>
                            <p className="text-xs font-bold leading-snug line-clamp-2">
                              {previewShort.shortTitle}
                            </p>
                            <p className="text-[10px] opacity-85 line-clamp-1">
                              {previewShort.shortsCaption}
                            </p>
                          </div>
                          <div className="flex flex-col items-center gap-3 pb-1 text-white">
                            <Heart className="h-5 w-5 drop-shadow" />
                            <MessageCircle className="h-5 w-5 drop-shadow" />
                            <Share2 className="h-5 w-5 drop-shadow" />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
                    {!localVideoUrl && !autoCutBlobUrl && (previewShort.clipSegments?.length ?? 0) > 1 && (
                      <div className="w-full flex flex-wrap items-center justify-center gap-1 pb-1">
                        {previewShort.clipSegments.map((seg, idx) => (
                          <button
                            key={`modal-seg-${idx}`}
                            type="button"
                            onClick={() => {
                              setActiveMixPart(idx);
                              setPreviewReplayKey((k) => k + 1);
                            }}
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                              activeMixPart === idx
                                ? "border-studio-pulse bg-studio-pulse text-white"
                                : "border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
                            }`}
                          >
                            Part {idx + 1}: {seg}
                          </button>
                        ))}
                      </div>
                    )}
                    {!localVideoUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewReplayKey((k) => k + 1)}
                        className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 font-medium text-studio-ink hover:border-studio-accent"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Replay Cut
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowOverlayText((v) => !v)}
                      className={`rounded-lg border px-2 py-1 font-medium ${
                        showOverlayText
                          ? "border-studio-accent/50 bg-studio-accent/15 text-studio-ink"
                          : "border-studio-border bg-studio-bg text-studio-muted"
                      }`}
                    >
                      Overlay
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSafeZone((v) => !v)}
                      className={`rounded-lg border px-2 py-1 font-medium ${
                        showSafeZone
                          ? "border-studio-pulse/50 bg-studio-pulse/15 text-studio-ink"
                          : "border-studio-border bg-studio-bg text-studio-muted"
                      }`}
                    >
                      Shorts UI
                    </button>
                  </div>
                </div>

                {/* Short Details & Direct Post Actions */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-2.5 text-xs">
                    <p className="text-studio-pulse">
                      <strong>3-Second Opening Hook:</strong> {previewShort.hookLine}
                    </p>
                    <p className="text-studio-muted">
                      <strong>9:16 Framing Cue:</strong> {previewShort.verticalCropNotes}
                    </p>
                    {previewShort.scriptBeats && (
                      <pre className="rounded-lg border border-studio-border bg-studio-surface p-2.5 font-mono text-[11px] text-studio-ink whitespace-pre-wrap">
                        {previewShort.scriptBeats}
                      </pre>
                    )}
                    <div>
                      <p className="font-semibold text-studio-ink mb-1">Shorts Caption:</p>
                      <p className="rounded-lg border border-studio-border bg-studio-surface p-2.5 text-studio-ink/90">
                        {previewShort.shortsCaption}
                      </p>
                    </div>
                  </div>

                  {/* Interactive AI Video Edit Studio Controls */}
                  <div className="rounded-xl border border-studio-accent/35 bg-studio-bg p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-studio-ink inline-flex items-center gap-1.5">
                        <Wand2 className="h-3.5 w-3.5 text-studio-accent" />
                        AI Video Edit Studio &bull; {formatAiEditBadgeSummary(previewShort.editPlan, previewShort.editStyle)}
                      </span>
                      <span className="font-mono text-[10px] text-studio-muted">
                        Pace {previewShort.editPlan?.pacingMultiplier?.toFixed(2) ?? "1.04"}x &bull;{" "}
                        {previewShort.editPlan?.audioProfile ?? "PUNCHY_VOICE"}
                      </span>
                    </div>
                    {previewShort.aiEditNotes && (
                      <p className="text-[11px] text-studio-muted leading-relaxed">
                        {previewShort.aiEditNotes}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SHORT_EDIT_STYLE_OPTIONS.map((opt) => {
                        const active =
                          (previewShort.editPlan?.presetName || previewShort.editStyle) === opt.value ||
                          (opt.value === "AUTO" && selectedEditStyle === "AUTO");
                        return (
                          <button
                            key={`modal-style-${opt.value}`}
                            type="button"
                            disabled={enhancingId === previewShort.id}
                            onClick={() => void handleEnhanceShort(previewShort, opt.value, enhanceDirection)}
                            title={opt.summary}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                              active
                                ? "border-studio-accent bg-studio-accent text-studio-accent-ink"
                                : "border-studio-border bg-studio-surface text-studio-ink hover:border-studio-accent"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={enhanceDirection}
                        onChange={(e) => setEnhanceDirection(e.target.value)}
                        placeholder="Optional AI direction (e.g. faster zoom punch + punchier boss captions)"
                        className="flex-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5 text-[11px] text-studio-ink focus:border-studio-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={enhancingId === previewShort.id}
                        onClick={() =>
                          void handleEnhanceShort(
                            previewShort,
                            (previewShort.editPlan?.presetName as ShortEditStyle) || selectedEditStyle,
                            enhanceDirection
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-studio-accent px-3 py-1.5 text-[11px] font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                      >
                        {enhancingId === previewShort.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        AI Re-Edit &amp; Render
                      </button>
                    </div>
                    {previewShort.editPlan?.captionBeats && previewShort.editPlan.captionBeats.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-studio-muted">
                          Synced Kinetic Caption Beats ({previewShort.editPlan.captionBeats.length})
                        </p>
                        <div className="max-h-24 overflow-y-auto rounded-lg border border-studio-border bg-studio-surface p-2 space-y-1 font-mono text-[10px]">
                          {previewShort.editPlan.captionBeats.map((b, idx) => (
                            <div key={`beat-${idx}`} className="flex items-center justify-between gap-2 text-studio-ink">
                              <span>
                                <span className="text-studio-accent">{b.startSeconds.toFixed(1)}s–{b.endSeconds.toFixed(1)}s</span>{" "}
                                {b.text}
                              </span>
                              {b.highlightWord && (
                                <span className="rounded bg-studio-accent/15 px-1.5 py-0.5 text-[9px] font-bold text-studio-accent">
                                  POP: {b.highlightWord}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-studio-emerald/35 bg-studio-bg p-4 space-y-3">
                    <p className="text-xs font-bold text-studio-ink">
                      Ready to Post This Short?
                    </p>
                    {youtubeStatus && !youtubeStatus.connected && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-studio-amber/40 bg-studio-amber/10 px-3 py-2 text-[11px] text-studio-amber">
                        <span>
                          Direct upload to YouTube requires YouTube OAuth. &ldquo;Post Immediately&rdquo; works right away without OAuth.
                        </span>
                        {youtubeStatus.oauthConfigured ? (
                          <button
                            type="button"
                            disabled={connectingYoutube}
                            onClick={() => void handleConnectYoutubeOauth()}
                            className="inline-flex items-center gap-1 rounded-lg bg-studio-accent px-2.5 py-1 text-[11px] font-semibold text-studio-accent-ink hover:opacity-90"
                          >
                            <Link2 className="h-3 w-3" />
                            Connect YouTube
                          </button>
                        ) : (
                          <Link
                            href="/youtube-publish"
                            className="inline-flex items-center gap-1 rounded-lg border border-studio-amber/45 bg-studio-surface px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:border-studio-accent"
                          >
                            Setup OAuth <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                      </div>
                    )}
                    {instagramStatus?.connected &&
                      instagramStatus.connectedUsername &&
                      instagramStatus.connectedUsername !== "instagram_creator" && (
                        <div className="flex items-center gap-1.5 rounded-lg border border-fuchsia-500/35 bg-fuchsia-500/10 px-3 py-1.5 text-[11px] text-fuchsia-200">
                          <Instagram className="h-3.5 w-3.5 shrink-0 text-fuchsia-400" />
                          <span>
                            Instagram Reels target:{" "}
                            <strong className="font-mono">
                              @{instagramStatus.connectedUsername.replace(/^@/, "")}
                            </strong>
                          </span>
                        </div>
                      )}
                    {instagramStatus && !instagramStatus.connected && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-fuchsia-500/35 bg-fuchsia-500/10 px-3 py-2 text-[11px] text-fuchsia-200">
                        <span>
                          Direct upload to Instagram Reels requires connecting Instagram in Direct Publish.
                        </span>
                        <Link
                          href="/youtube-publish#instagram-reels"
                          className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-500/45 bg-studio-surface px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:border-fuchsia-400"
                        >
                          <Instagram className="h-3 w-3 text-fuchsia-400" />
                          Setup Instagram Reels <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                    )}
                    <p className="text-[11px] text-studio-muted">
                      To upload to YouTube, connect OAuth and attach a video clip or use a ready auto-cut clip. Copying the kit and marking it posted only changes its status in StudioPulse.
                    </p>
                    {previewShort.cutClipStatus === "FAILED" && previewShort.cutClipError && (
                      <div className="rounded-lg border border-studio-rose/35 bg-studio-rose/10 px-3 py-2 text-[11px] text-studio-rose">
                        {previewShort.cutClipError}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="file"
                        accept="video/mp4,video/quicktime,video/webm,video/*"
                        onChange={(e) => setPostFile(e.target.files?.[0] ?? null)}
                        className="text-[11px] text-studio-muted file:mr-2 file:rounded-lg file:border file:border-studio-border file:bg-studio-surface file:px-2.5 file:py-1 file:text-[11px] file:font-medium file:text-studio-ink"
                      />
                      <select
                        aria-label="Preview modal upload privacy"
                        value={postPrivacy}
                        onChange={(e) =>
                          setPostPrivacy(e.target.value as "public" | "unlisted" | "private")
                        }
                        className="rounded-lg border border-studio-border bg-studio-surface px-2 py-1 text-[11px] text-studio-ink"
                      >
                        <option value="public">Public</option>
                        <option value="unlisted">Unlisted</option>
                        <option value="private">Private</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <CopyButton text={formatQueuedShortCopyBundle(previewShort)} label="Copy Short Kit" />
                      {!previewShort.cutClipReady && (
                        <button
                          type="button"
                          disabled={cuttingId === previewShort.id}
                          onClick={() => void handleCutClipNow(previewShort, postFile)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-surface px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent disabled:opacity-50"
                        >
                          {cuttingId === previewShort.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Scissors className="h-3.5 w-3.5" />
                          )}
                          Cut 9:16 Video Now
                        </button>
                      )}
                      {!isShortPublishedToYoutube(previewShort) && (
                        <>
                          {previewShort.cutClipReady && (
                            <button
                              type="button"
                              disabled={postingId === previewShort.id || !youtubeStatus?.connected}
                              onClick={async () => {
                                await handlePostNow(previewShort, "autocut");
                                setPreviewShort(null);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-studio-emerald px-3 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                            >
                              <Upload className="h-3.5 w-3.5" />
                              Publish Auto-Cut Short
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={postingId === previewShort.id}
                            onClick={async () => {
                              await handlePostNow(previewShort, "mark");
                              setPreviewShort(null);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-studio-accent px-3 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Copy Kit &amp; Mark as Posted (No Upload)
                          </button>
                          {postFile && (
                            <button
                              type="button"
                              disabled={postingId === previewShort.id || !youtubeStatus?.connected}
                              onClick={async () => {
                                await handlePostNow(previewShort, "file");
                                setPreviewShort(null);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-studio-emerald px-3 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                            >
                              <Upload className="h-3.5 w-3.5" />
                              Upload Selected File
                            </button>
                          )}
                        </>
                      )}
                      {!previewShort.publishedInstagramUrl && (
                        <>
                          {previewShort.cutClipReady && (
                            <button
                              type="button"
                              disabled={postingInstagramId === previewShort.id || !instagramStatus?.connected}
                              onClick={async () => {
                                await handlePostToInstagram(previewShort, "autocut");
                                setPreviewShort(null);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                            >
                              <Instagram className="h-3.5 w-3.5" />
                              Post Auto-Cut to Instagram Reels
                            </button>
                          )}
                          {postFile && (
                            <button
                              type="button"
                              disabled={postingInstagramId === previewShort.id || !instagramStatus?.connected}
                              onClick={async () => {
                                await handlePostToInstagram(previewShort, "file");
                                setPreviewShort(null);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                            >
                              <Instagram className="h-3.5 w-3.5" />
                              Upload File to Instagram Reels
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </StudioShell>
  );
}
