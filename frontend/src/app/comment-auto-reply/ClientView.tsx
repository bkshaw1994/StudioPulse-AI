"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Heart,
  Info,
  Loader2,
  MessageCircle,
  Power,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
} from "lucide-react";
import { HydrationSafeDateTime } from "@/components/HydrationSafeDateTime";
import { DataLoadingState } from "@/components/LoadingState";
import { PaginationBar } from "@/components/PaginationBar";
import { StudioShell } from "@/components/StudioShell";
import { api } from "@/lib/api";
import { paginateItems } from "@/lib/pagination";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";
import type {
  YoutubeAutoReplySettingsResponse,
  YoutubeRecentCommentItem,
} from "@/types/api";

type CommentSectionTab = "unreplied" | "all";

const VOICE_PRESETS: Array<{ label: string; prompt: string }> = [
  {
    label: "Warm & Appreciative",
    prompt:
      "Warm, grateful, and down-to-earth. Thank viewers genuinely, keep replies under 2 sentences, and match the energy of their comment.",
  },
  {
    label: "Helpful & Direct",
    prompt:
      "Concise, clear, and helpful. Answer quick questions directly using context from the video title without overpromising or adding filler.",
  },
  {
    label: "Conversation Starter",
    prompt:
      "Upbeat and engaging creator voice. Acknowledge the viewer's takeaway and ask a quick, friendly follow-up question when natural.",
  },
  {
    label: "Minimal & Crisp",
    prompt:
      "Brief, authentic, and respectful. One short sentence acknowledging the viewer without emojis or hype.",
  },
];

function getAttemptBadge(comment: YoutubeRecentCommentItem): {
  label: string;
  className: string;
} {
  if (comment.alreadyRepliedByOwner) {
    return {
      label: "Replied on YouTube",
      className: "border-studio-emerald/30 bg-studio-emerald/10 text-studio-emerald",
    };
  }
  switch (comment.attemptStatus) {
    case "REPLIED":
      return {
        label: "Auto-replied",
        className: "border-studio-emerald/30 bg-studio-emerald/10 text-studio-emerald",
      };
    case "SKIPPED":
      return {
        label: "Skipped by guardrails",
        className: "border-studio-border bg-studio-bg text-studio-muted",
      };
    case "FAILED":
      return {
        label: "Post failed",
        className: "border-studio-rose/40 bg-studio-rose/10 text-studio-rose",
      };
    case "PROCESSING":
      return {
        label: "Processing",
        className: "border-studio-amber/40 bg-studio-amber/10 text-studio-amber",
      };
    default:
      return {
        label: "Needs reply",
        className: "border-studio-accent/30 bg-studio-accent/10 text-studio-accent",
      };
  }
}

export default function CommentAutoReplyPage() {
  const { user, aiStatus } = useStudioWorkspace();
  const [settings, setSettings] = useState<YoutubeAutoReplySettingsResponse | null>(null);
  const [instructions, setInstructions] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [youtubeConnected, setYoutubeConnected] = useState<boolean | null>(null);
  const [hasAiKey, setHasAiKey] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [recentComments, setRecentComments] = useState<YoutubeRecentCommentItem[] | null>(null);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<CommentSectionTab>("unreplied");
  const [unrepliedPage, setUnrepliedPage] = useState(1);
  const [allCommentsPage, setAllCommentsPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [draftReplies, setDraftReplies] = useState<Record<string, string>>({});
  const [skipReasons, setSkipReasons] = useState<Record<string, string>>({});
  const [draftingCommentId, setDraftingCommentId] = useState<string | null>(null);
  const [postingCommentId, setPostingCommentId] = useState<string | null>(null);

  const [sandboxComment, setSandboxComment] = useState("");
  const [sandboxVideoTitle, setSandboxVideoTitle] = useState("");
  const [sandboxPreview, setSandboxPreview] = useState<string | null>(null);
  const [sandboxSkipReason, setSandboxSkipReason] = useState<string | null>(null);
  const [sandboxLoading, setSandboxLoading] = useState(false);

  const handleLoadRecentComments = useCallback(async () => {
    setCommentsLoading(true);
    setError(null);
    try {
      const items = await api.listYoutubeAutoReplyComments();
      setRecentComments(items);
      setUnrepliedPage(1);
      setAllCommentsPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load recent YouTube comments.");
    } finally {
      setCommentsLoading(false);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [replySettings, youtubeStatus, apiKeyStatus] = await Promise.all([
        api.getYoutubeAutoReplySettings(),
        api.getYoutubePublishStatus(),
        api.getApiKeyStatus(),
      ]);
      setSettings(replySettings);
      setEnabled(replySettings.enabled);
      setInstructions(replySettings.instructions);
      setYoutubeConnected(youtubeStatus.connected);
      setHasAiKey(apiKeyStatus.hasByokKey || apiKeyStatus.serverFallbackAvailable);
      if (youtubeStatus.connected) {
        void handleLoadRecentComments();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load comment auto-reply settings.");
    } finally {
      setLoading(false);
    }
  }, [handleLoadRecentComments]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const toggleAutoReply = async (nextEnabled: boolean) => {
    setToggling(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.saveYoutubeAutoReplySettings({
        enabled: nextEnabled,
        instructions,
      });
      setSettings(updated);
      setEnabled(updated.enabled);
      setInstructions(updated.instructions);
      setNotice(
        updated.enabled
          ? "Auto-Reply is now ON. StudioPulse will reply automatically to new unanswered public comments every minute."
          : "Auto-Reply is now OFF."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update Auto-Reply state.");
    } finally {
      setToggling(false);
    }
  };

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.saveYoutubeAutoReplySettings({ enabled, instructions });
      setSettings(updated);
      setEnabled(updated.enabled);
      setInstructions(updated.instructions);
      setNotice(updated.enabled ? "Settings saved. Auto-Reply is ON." : "Settings saved. Auto-Reply is OFF.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save comment auto-reply settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleScanNow = async () => {
    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.scanYoutubeAutoReplyNow();
      const refreshed = await api.getYoutubeAutoReplySettings();
      setSettings(refreshed);
      if (result.checkedComments === 0) {
        setNotice("Scan complete: no new unanswered public comments found since the last check.");
      } else {
        setNotice(
          `Scan complete (${result.checkedComments} checked): ${result.repliedCount} replied, ${result.skippedCount} skipped, ${result.failedCount} failed.`
        );
      }
      if (youtubeConnected) {
        void handleLoadRecentComments();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not scan YouTube comments.");
    } finally {
      setScanning(false);
    }
  };

  const handleDraftReply = async (comment: YoutubeRecentCommentItem) => {
    setDraftingCommentId(comment.commentId);
    setError(null);
    setSkipReasons((prev) => {
      const next = { ...prev };
      delete next[comment.commentId];
      return next;
    });
    try {
      const preview = await api.previewYoutubeAutoReply({
        commentText: comment.text,
        videoTitle: comment.videoTitle || undefined,
        instructions: instructions.trim() || undefined,
      });
      if (preview.skipped) {
        setSkipReasons((prev) => ({
          ...prev,
          [comment.commentId]: preview.reason || "Skipped by safety guardrails.",
        }));
      } else {
        setDraftReplies((prev) => ({
          ...prev,
          [comment.commentId]: preview.replyText,
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not draft AI reply.");
    } finally {
      setDraftingCommentId(null);
    }
  };

  const handlePostManualReply = async (comment: YoutubeRecentCommentItem) => {
    const replyText = (draftReplies[comment.commentId] ?? "").trim();
    if (!replyText) {
      setError("Write or generate a reply before posting to YouTube.");
      return;
    }
    setPostingCommentId(comment.commentId);
    setError(null);
    setNotice(null);
    try {
      await api.postYoutubeAutoReplyManual({
        commentId: comment.commentId,
        replyText,
      });
      setRecentComments((prev) =>
        prev
          ? prev.map((item) =>
              item.commentId === comment.commentId
                ? { ...item, alreadyRepliedByOwner: true, attemptStatus: "REPLIED" }
                : item
            )
          : prev
      );
      setSettings((prev) =>
        prev ? { ...prev, totalReplies: prev.totalReplies + 1 } : prev
      );
      setNotice("Reply posted live to YouTube and marked so auto-reply won't double-post.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post reply to YouTube.");
    } finally {
      setPostingCommentId(null);
    }
  };

  const handleSandboxPreview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!sandboxComment.trim()) return;
    setSandboxLoading(true);
    setError(null);
    setSandboxPreview(null);
    setSandboxSkipReason(null);
    try {
      const preview = await api.previewYoutubeAutoReply({
        commentText: sandboxComment.trim(),
        videoTitle: sandboxVideoTitle.trim() || undefined,
        instructions: instructions.trim() || undefined,
      });
      if (preview.skipped) {
        setSandboxSkipReason(preview.reason || "Skipped by safety and relevance guardrails.");
      } else {
        setSandboxPreview(preview.replyText);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate reply preview.");
    } finally {
      setSandboxLoading(false);
    }
  };

  const unrepliedComments = useMemo(
    () =>
      (recentComments ?? []).filter(
        (comment) => !comment.alreadyRepliedByOwner && comment.attemptStatus !== "REPLIED"
      ),
    [recentComments]
  );

  const allComments = recentComments ?? [];

  const activeList = activeTab === "unreplied" ? unrepliedComments : allComments;
  const activePage = activeTab === "unreplied" ? unrepliedPage : allCommentsPage;
  const paginatedSlice = useMemo(
    () => paginateItems(activeList, activePage, pageSize),
    [activeList, activePage, pageSize]
  );

  const canEnable = youtubeConnected === true && hasAiKey === true;

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Comment Auto-Reply"
      pageSubtitle="Turn on AI auto-replies and manage unreplied & all YouTube comments"
    >
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-6">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-studio-rose/40 bg-studio-rose/10 p-4 text-sm text-studio-rose">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        )}
        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-studio-emerald/30 bg-studio-emerald/10 p-4 text-sm text-studio-emerald">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <p>{notice}</p>
          </div>
        )}

        <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-xl border border-studio-emerald/30 bg-studio-emerald/10 p-2.5 text-studio-emerald">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-studio-ink">AI comment assistant</h2>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      enabled
                        ? "border-studio-emerald/40 bg-studio-emerald/10 text-studio-emerald"
                        : "border-studio-border bg-studio-bg text-studio-muted"
                    }`}
                  >
                    {enabled ? "Auto-Reply On" : "Auto-Reply Off"}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-5 text-studio-muted">
                  Checks for new unanswered public comments every minute using each video&apos;s title for
                  context, and skips threads where your channel already replied.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void toggleAutoReply(!enabled)}
              disabled={toggling || saving || (!canEnable && !enabled)}
              className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                enabled
                  ? "border border-studio-emerald/40 bg-studio-emerald/15 text-studio-emerald hover:bg-studio-emerald/25"
                  : "bg-studio-accent text-white hover:opacity-90"
              }`}
            >
              {toggling ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Power className="h-4 w-4" />
              )}
              {toggling
                ? "Updating…"
                : enabled
                  ? "Turn Off Auto-Reply"
                  : "Turn On Auto-Reply"}
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-studio-border bg-studio-surface/70 p-4">
          <div className="flex items-start gap-2.5 text-xs leading-5 text-studio-muted">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-studio-accent" />
            <p>
              <span className="font-semibold text-studio-ink">About comment likes &amp; Creator Hearts (Love):</span>{" "}
              Google&apos;s official YouTube Data API v3 does not expose an endpoint for liking viewer comments or
              adding Creator Hearts (&ldquo;reacting with love&rdquo;). Replies are fully automated here, and each
              comment below includes a <span className="font-medium text-studio-ink">Like / Love in Studio</span>{" "}
              shortcut link so you can heart comments directly in YouTube Studio.
            </p>
          </div>
        </section>

        {youtubeConnected === false && (
          <div className="rounded-xl border border-studio-amber/40 bg-studio-amber/10 p-4 text-sm text-studio-amber">
            Connect your YouTube account in{" "}
            <Link href="/youtube-publish" className="font-semibold underline underline-offset-2">
              Direct Publish
            </Link>{" "}
            before enabling automatic replies or loading live comments.
          </div>
        )}
        {hasAiKey === false && (
          <div className="rounded-xl border border-studio-amber/40 bg-studio-amber/10 p-4 text-sm text-studio-amber">
            Add a Gemini key or configure a server AI key in{" "}
            <Link href="/settings" className="font-semibold underline underline-offset-2">
              Settings
            </Link>{" "}
            before enabling automatic replies or testing AI drafts.
          </div>
        )}

        {loading ? (
          <div className="space-y-5">
            <DataLoadingState label="Loading comment reply settings..." />
          </div>
        ) : (
          <>
            <form onSubmit={saveSettings} className="space-y-5">
              <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-studio-ink">Automatic scan &amp; metrics</h2>
                    <p className="mt-1 text-xs leading-5 text-studio-muted">
                      Background polling runs every minute while Auto-Reply is ON, or trigger an immediate scan.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleScanNow()}
                      disabled={scanning || !settings?.enabled || !canEnable}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-semibold text-studio-ink transition hover:border-studio-accent disabled:cursor-not-allowed disabled:opacity-50"
                      title={
                        settings?.enabled
                          ? "Scan for new public comments immediately"
                          : "Turn on Auto-Reply above first to run an automatic scan"
                      }
                    >
                      {scanning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      {scanning ? "Scanning…" : "Run Scan Now"}
                    </button>
                  </div>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-4">
                    <p className="text-[11px] uppercase tracking-wide text-studio-muted">Replies posted</p>
                    <p className="mt-1 text-xl font-bold text-studio-ink">{settings?.totalReplies ?? 0}</p>
                  </div>
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-4">
                    <p className="text-[11px] uppercase tracking-wide text-studio-muted">Posting failures</p>
                    <p className="mt-1 text-xl font-bold text-studio-ink">{settings?.failedReplies ?? 0}</p>
                  </div>
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-4">
                    <p className="text-[11px] uppercase tracking-wide text-studio-muted">Last scan</p>
                    <p className="mt-1 text-sm font-semibold text-studio-ink">
                      {settings?.lastCheckedAt ? (
                        <HydrationSafeDateTime value={settings.lastCheckedAt} />
                      ) : (
                        "Not checked yet"
                      )}
                    </p>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <label htmlFor="reply-instructions" className="text-sm font-bold text-studio-ink">
                    Reply style
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {VOICE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setInstructions(preset.prompt)}
                        className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-[11px] font-medium text-studio-muted transition hover:border-studio-accent hover:text-studio-ink"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mt-1 text-xs leading-5 text-studio-muted">
                  Describe the channel voice. Viewer comments are treated as untrusted text; unsafe, abusive,
                  or spam comments may be skipped.
                </p>
                <textarea
                  id="reply-instructions"
                  value={instructions}
                  onChange={(event) => setInstructions(event.target.value)}
                  maxLength={500}
                  rows={4}
                  className="mt-3 w-full resize-y rounded-xl border border-studio-border bg-studio-bg p-3 text-sm text-studio-ink outline-none focus:border-studio-accent"
                  placeholder="Friendly, concise, and professional. Match the channel's voice."
                />
                <div className="mt-2 flex items-center justify-between">
                  <p className="text-[11px] text-studio-muted">{instructions.length}/500</p>
                  <button
                    type="submit"
                    disabled={saving || toggling || (enabled && !canEnable)}
                    className="inline-flex items-center gap-2 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    {saving ? "Saving…" : "Save style"}
                  </button>
                </div>
              </section>

              <section className="rounded-2xl border border-studio-emerald/20 bg-studio-emerald/5 p-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-studio-emerald" />
                  <p className="text-xs leading-5 text-studio-muted">
                    Only new top-level comments on videos confirmed public without an existing reply from your
                    channel are targeted. StudioPulse stores comment IDs and processing status for duplicate
                    prevention, never comment or reply text.
                  </p>
                </div>
              </section>
            </form>

            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-bold text-studio-ink">Channel comments</h2>
                  <p className="mt-1 text-xs leading-5 text-studio-muted">
                    Live public top-level viewer comments from your channel. Switch between Unreplied and All
                    Comments with pagination.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLoadRecentComments()}
                  disabled={commentsLoading || youtubeConnected !== true}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-xs font-semibold text-studio-ink transition hover:border-studio-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {commentsLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {recentComments === null ? "Load Comments" : "Refresh Comments"}
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-studio-border pb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab("unreplied")}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "unreplied"
                      ? "bg-studio-accent text-white"
                      : "border border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  Unreplied Comments
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                      activeTab === "unreplied"
                        ? "bg-white/20 text-white"
                        : "bg-studio-surface text-studio-ink"
                    }`}
                  >
                    {unrepliedComments.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("all")}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "all"
                      ? "bg-studio-accent text-white"
                      : "border border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  All Comments
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                      activeTab === "all"
                        ? "bg-white/20 text-white"
                        : "bg-studio-surface text-studio-ink"
                    }`}
                  >
                    {allComments.length}
                  </span>
                </button>
              </div>

              {commentsLoading && recentComments === null ? (
                <div className="mt-4">
                  <DataLoadingState label="Fetching recent comments from YouTube..." />
                </div>
              ) : recentComments === null ? (
                <p className="mt-4 rounded-xl border border-dashed border-studio-border bg-studio-bg/50 p-4 text-xs text-studio-muted">
                  Click <span className="font-semibold text-studio-ink">Load Comments</span> to view unreplied
                  and all public comments across your channel.
                </p>
              ) : activeList.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-studio-border bg-studio-bg/50 p-4 text-xs text-studio-muted">
                  {activeTab === "unreplied"
                    ? "All caught up! No unreplied viewer comments found in the loaded batch."
                    : "No recent public top-level viewer comments were found on your connected channel."}
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {paginatedSlice.items.map((comment) => {
                    const badge = getAttemptBadge(comment);
                    const draft = draftReplies[comment.commentId] ?? "";
                    const skipReason = skipReasons[comment.commentId];
                    const isDrafting = draftingCommentId === comment.commentId;
                    const isPosting = postingCommentId === comment.commentId;
                    const studioCommentsUrl = `https://studio.youtube.com/video/${encodeURIComponent(
                      comment.videoId
                    )}/comments`;
                    const watchCommentUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(
                      comment.videoId
                    )}&lc=${encodeURIComponent(comment.commentId)}`;

                    return (
                      <article
                        key={comment.commentId}
                        className="rounded-xl border border-studio-border bg-studio-bg p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-studio-ink">
                              {comment.authorDisplayName || "Viewer"}
                            </span>
                            <span className="text-studio-muted">&bull;</span>
                            <span className="text-studio-muted">
                              <HydrationSafeDateTime value={comment.publishedAt} />
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md border border-studio-border bg-studio-surface px-2 py-0.5 text-[11px] text-studio-muted">
                              <ThumbsUp className="h-3 w-3" />
                              {comment.likeCount}
                            </span>
                            {comment.videoTitle && (
                              <span className="rounded-md border border-studio-border bg-studio-surface px-2 py-0.5 text-[11px] text-studio-muted">
                                {comment.videoTitle}
                              </span>
                            )}
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-studio-ink">
                          {comment.text}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-studio-muted">
                          <a
                            href={studioCommentsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-studio-rose transition hover:underline"
                          >
                            <Heart className="h-3 w-3" />
                            Like / Love in YouTube Studio
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                          <a
                            href={watchCommentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 transition hover:text-studio-ink hover:underline"
                          >
                            View on YouTube
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </div>

                        {skipReason && (
                          <p className="mt-2 rounded-lg border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-muted">
                            {skipReason}
                          </p>
                        )}

                        {!comment.alreadyRepliedByOwner && comment.attemptStatus !== "REPLIED" && (
                          <div className="mt-3 space-y-2 border-t border-studio-border/60 pt-3">
                            <textarea
                              value={draft}
                              onChange={(event) =>
                                setDraftReplies((prev) => ({
                                  ...prev,
                                  [comment.commentId]: event.target.value,
                                }))
                              }
                              rows={2}
                              maxLength={1000}
                              placeholder="Generate an AI draft or write your own reply..."
                              className="w-full resize-y rounded-lg border border-studio-border bg-studio-surface p-2.5 text-xs text-studio-ink outline-none focus:border-studio-accent"
                            />
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => void handleDraftReply(comment)}
                                disabled={isDrafting || isPosting || hasAiKey !== true}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-surface px-3 py-1.5 text-xs font-semibold text-studio-ink transition hover:border-studio-accent disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isDrafting ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3.5 w-3.5 text-studio-emerald" />
                                )}
                                {isDrafting ? "Drafting…" : "Draft AI Reply"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePostManualReply(comment)}
                                disabled={isPosting || isDrafting || !draft.trim()}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-studio-accent px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isPosting ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Send className="h-3.5 w-3.5" />
                                )}
                                {isPosting ? "Posting…" : "Post Reply"}
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}

                  <PaginationBar
                    page={paginatedSlice.page}
                    totalPages={paginatedSlice.totalPages}
                    totalItems={paginatedSlice.totalItems}
                    startIndex={paginatedSlice.startIndex}
                    endIndex={paginatedSlice.endIndex}
                    pageSize={pageSize}
                    pageSizeOptions={[10, 25, 50]}
                    onPageChange={(nextPage) => {
                      if (activeTab === "unreplied") {
                        setUnrepliedPage(nextPage);
                      } else {
                        setAllCommentsPage(nextPage);
                      }
                    }}
                    onPageSizeChange={(nextSize) => {
                      setPageSize(nextSize);
                      setUnrepliedPage(1);
                      setAllCommentsPage(1);
                    }}
                  />
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
              <h2 className="text-sm font-bold text-studio-ink">Test reply voice (dry run)</h2>
              <p className="mt-1 text-xs leading-5 text-studio-muted">
                Try a sample comment against your current reply style before turning on automatic posting. Nothing
                is posted to YouTube.
              </p>
              <form onSubmit={handleSandboxPreview} className="mt-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={sandboxVideoTitle}
                    onChange={(event) => setSandboxVideoTitle(event.target.value)}
                    maxLength={140}
                    placeholder="Optional video title for context"
                    className="rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink outline-none focus:border-studio-accent"
                  />
                  <input
                    type="text"
                    value={sandboxComment}
                    onChange={(event) => setSandboxComment(event.target.value)}
                    maxLength={500}
                    placeholder="Sample viewer comment (e.g. How did you light the desk setup?)"
                    className="rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink outline-none focus:border-studio-accent"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sandboxLoading || !sandboxComment.trim() || hasAiKey !== true}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-xs font-semibold text-studio-ink transition hover:border-studio-accent disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {sandboxLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-studio-emerald" />
                    )}
                    {sandboxLoading ? "Generating preview…" : "Test AI Reply"}
                  </button>
                </div>
              </form>
              {sandboxPreview && (
                <div className="mt-3 rounded-xl border border-studio-emerald/30 bg-studio-emerald/5 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-studio-emerald">
                    AI Preview Output
                  </p>
                  <p className="mt-1 text-sm text-studio-ink">{sandboxPreview}</p>
                </div>
              )}
              {sandboxSkipReason && (
                <div className="mt-3 rounded-xl border border-studio-border bg-studio-bg p-3.5 text-xs text-studio-muted">
                  {sandboxSkipReason}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </StudioShell>
  );
}
