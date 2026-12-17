"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Award,
  BadgeCheck,
  Copy,
  Eye,
  ExternalLink,
  Film,
  Loader2,
  Lock,
  Send,
  RefreshCw,
  Stamp,
  Sparkles,
  Tv,
  Users,
} from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import {
  computeCreatorRankSummary,
  type MilestoneStamp,
  type StampCategory,
  type StampTierTone,
} from "@/lib/creatorRank";
import {
  buildCelebrationPost,
  getShareableMilestones,
} from "@/lib/milestoneCelebrations";
import { formatLiveCount, formatSubscriberDisplay } from "@/lib/liveStats";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

const TONE_STYLES: Record<
  StampTierTone,
  { border: string; bg: string; text: string; ring: string }
> = {
  muted: {
    border: "border-studio-border",
    bg: "bg-studio-elevated",
    text: "text-studio-muted",
    ring: "border-studio-muted/40 text-studio-muted",
  },
  emerald: {
    border: "border-studio-emerald/45",
    bg: "bg-studio-emerald/10",
    text: "text-studio-emerald",
    ring: "border-studio-emerald text-studio-emerald bg-studio-emerald/10",
  },
  pulse: {
    border: "border-studio-pulse/45",
    bg: "bg-studio-pulse/10",
    text: "text-studio-pulse",
    ring: "border-studio-pulse text-studio-pulse bg-studio-pulse/10",
  },
  accent: {
    border: "border-studio-accent/50",
    bg: "bg-studio-accent/12",
    text: "text-studio-accent",
    ring: "border-studio-accent text-studio-accent bg-studio-accent/15",
  },
  amber: {
    border: "border-studio-amber/50",
    bg: "bg-studio-amber/12",
    text: "text-studio-amber",
    ring: "border-studio-amber text-studio-amber bg-studio-amber/15",
  },
  rose: {
    border: "border-studio-rose/50",
    bg: "bg-studio-rose/12",
    text: "text-studio-rose",
    ring: "border-studio-rose text-studio-rose bg-studio-rose/15",
  },
};

const CATEGORY_META: Record<
  StampCategory,
  { title: string; subtitle: string; icon: typeof Users }
> = {
  subscribers: {
    title: "Subscriber Rank Stamps",
    subtitle: "Creator rank tiers stamped automatically once subscriber milestones are reached.",
    icon: Users,
  },
  views: {
    title: "View Milestone Stamps",
    subtitle: "Channel view milestones unlocked from your live YouTube views.",
    icon: Eye,
  },
  uploads: {
    title: "Upload Consistency Stamps",
    subtitle: "Publishing milestone stamps earned by shipping videos consistently.",
    icon: Film,
  },
};

function getInitials(name?: string | null): string {
  if (!name) return "SP";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ProfilePage() {
  const {
    user,
    channel,
    snapshot,
    aiStatus,
    loading,
    loadingSnapshot: refreshing,
    error: workspaceError,
    forceRefreshSnapshot,
  } = useStudioWorkspace();

  const [localError, setLocalError] = useState<string | null>(null);
  const [selectedMilestoneId, setSelectedMilestoneId] = useState("");
  const [celebrationPost, setCelebrationPost] = useState("");
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const error = localError ?? workspaceError;

  const handleRefresh = async () => {
    setLocalError(null);
    try {
      await forceRefreshSnapshot();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to refresh channel milestones");
    }
  };

  const rankSummary = useMemo(() => computeCreatorRankSummary(snapshot), [snapshot]);
  const shareableMilestones = useMemo(() => getShareableMilestones(snapshot), [snapshot]);
  const selectedMilestone = shareableMilestones.find(
    (milestone) => milestone.id === selectedMilestoneId
  ) ?? shareableMilestones[0] ?? null;

  useEffect(() => {
    if (!snapshot || shareableMilestones.length === 0) {
      setSelectedMilestoneId("");
      setCelebrationPost("");
      setCopyStatus(null);
      setCopyError(null);
      return;
    }

    const milestone =
      shareableMilestones.find((item) => item.id === selectedMilestoneId) ??
      shareableMilestones[0];
    setSelectedMilestoneId(milestone.id);
    setCelebrationPost(buildCelebrationPost(snapshot, milestone));
    setCopyStatus(null);
    setCopyError(null);
  }, [snapshot, shareableMilestones, selectedMilestoneId]);

  const groupedStamps = useMemo(() => {
    const groups: Record<StampCategory, MilestoneStamp[]> = {
      subscribers: [],
      views: [],
      uploads: [],
    };
    for (const stamp of rankSummary.stamps) {
      groups[stamp.category].push(stamp);
    }
    return groups;
  }, [rankSummary.stamps]);

  if (loading) {
    return (
      <div className="min-h-screen bg-studio-bg flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-studio-accent" />
      </div>
    );
  }

  const activeTone = TONE_STYLES[rankSummary.currentRank?.tone ?? "muted"];
  const subsText = formatSubscriberDisplay(snapshot?.subscriberText);
  const viewsText = formatLiveCount(rankSummary.views);
  const uploadsText = rankSummary.uploads != null ? formatLiveCount(rankSummary.uploads) : "—";
  const communityUrl = snapshot?.channelId
    ? `https://www.youtube.com/channel/${encodeURIComponent(snapshot.channelId)}/community`
    : snapshot?.channelUrl || "https://www.youtube.com";

  const handleMilestoneChange = (milestoneId: string) => {
    setSelectedMilestoneId(milestoneId);
    setCopyStatus(null);
    setCopyError(null);
    const milestone = shareableMilestones.find((item) => item.id === milestoneId);
    if (snapshot && milestone) {
      setCelebrationPost(buildCelebrationPost(snapshot, milestone));
    }
  };

  const handleCopyCelebration = async () => {
    setCopyStatus(null);
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(celebrationPost);
      setCopyStatus("Post copied. Open YouTube and paste it into a Community post.");
    } catch {
      setCopyError("Could not copy to clipboard. Check browser clipboard permissions and try again.");
    }
  };

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Creator Profile & Milestone Ranks"
      pageSubtitle={channel?.youtubeUrl || user?.email || undefined}
      headerActions={
        channel ? (
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Sync Rank
          </button>
        ) : undefined
      }
    >
      <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-8 space-y-6">
        {error && (
          <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-sm text-studio-rose">
            {error}
          </div>
        )}

        {/* Profile Overview & Active Rank Stamp Seal */}
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-6 sm:p-7 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-studio-accent/35 bg-studio-accent/15 text-xl font-bold text-studio-accent">
                {getInitials(user?.fullName)}
              </div>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-studio-ink truncate">
                    {user?.fullName || "Creator"}
                  </h2>
                  {rankSummary.currentRank && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${activeTone.ring}`}
                    >
                      <Award className="h-3 w-3" />
                      {rankSummary.currentRank.rankTitle}
                    </span>
                  )}
                </div>

                <p className="text-xs text-studio-muted truncate">{user?.email}</p>

                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-ink font-medium">
                    Channel: {snapshot?.channelTitle || channel?.title || "Not connected"}
                  </span>
                  <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 font-mono text-studio-ink tabular-nums">
                    Subs: {subsText}
                  </span>
                  <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 font-mono text-studio-ink tabular-nums">
                    Views: {viewsText}
                  </span>
                  <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 font-mono text-studio-ink tabular-nums">
                    Videos: {uploadsText}
                  </span>
                </div>
              </div>
            </div>

            {/* Official Tilted Rank Stamp Emblem */}
            <div className="flex items-center justify-between lg:justify-end gap-5 shrink-0">
              <div className="text-left lg:text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
                  Stamps Earned
                </p>
                <p className="text-2xl font-bold font-mono tabular-nums text-studio-ink">
                  {rankSummary.stampedCount}{" "}
                  <span className="text-sm font-normal text-studio-muted">
                    / {rankSummary.totalStampCount}
                  </span>
                </p>
              </div>

              <div
                aria-label="Current rank stamp"
                className={`relative flex h-28 w-28 shrink-0 flex-col items-center justify-center rounded-full border-2 border-dashed p-2 text-center select-none -rotate-6 shadow-sm ${activeTone.ring}`}
              >
                <div className="flex h-full w-full flex-col items-center justify-center rounded-full border border-current/40 px-2">
                  <Stamp className="h-4 w-4 mb-0.5" />
                  <span className="text-[9px] font-bold uppercase tracking-widest opacity-80">
                    {rankSummary.currentRank ? "YouTube Rank" : "Unranked"}
                  </span>
                  <span className="text-xs font-extrabold uppercase leading-tight mt-0.5">
                    {rankSummary.currentRank ? rankSummary.currentRank.stampLabel : "—"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Next Milestone Progress */}
          {!channel ? (
            <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-dashed border-studio-border bg-studio-bg p-4">
              <div className="flex items-center gap-2.5 text-xs text-studio-muted">
                <Tv className="h-4 w-4 text-studio-accent shrink-0" />
                <span>Connect your YouTube channel to track real milestones and earn profile stamps.</span>
              </div>
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink shrink-0"
              >
                Connect Channel
              </Link>
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-studio-border bg-studio-bg p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-studio-ink">
                  {rankSummary.nextRank
                    ? `Next Milestone Stamp: ${rankSummary.nextRank.rankTitle} (${rankSummary.nextRank.thresholdLabel})`
                    : rankSummary.currentRank
                    ? "Top Creator Tier Reached"
                    : "Subscriber milestone progress"}
                </span>
                <span className="font-mono text-studio-muted tabular-nums">
                  {rankSummary.subscribers == null
                    ? "—"
                    : rankSummary.nextRank && rankSummary.remainingSubscribersToNext != null
                    ? `${rankSummary.remainingSubscribersToNext.toLocaleString("en-US")} subs remaining (${rankSummary.progressToNextPct}%)`
                    : "100%"}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-studio-elevated">
                <div
                  className="h-full rounded-full bg-studio-accent transition-all duration-300"
                  style={{ width: `${rankSummary.progressToNextPct}%` }}
                />
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-studio-amber/40 bg-studio-surface p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-studio-amber/40 bg-studio-amber/10 text-studio-amber">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-studio-ink">
                  Celebrate &amp; Share a Milestone
                </h3>
                <p className="mt-1 text-xs text-studio-muted">
                  Detected from your channel snapshot. Edit the post, copy it, then paste it into a YouTube Community post.
                </p>
                <p className="mt-1 text-[11px] text-studio-muted">
                  These are milestones already reached in the latest snapshot; they may not have been reached today.
                </p>
              </div>
            </div>
            {channel && (
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                Refresh milestones
              </button>
            )}
          </div>

          {!channel ? (
            <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg p-4 text-xs text-studio-muted">
              Connect a YouTube channel to detect subscriber, view, and like milestones.
            </div>
          ) : shareableMilestones.length === 0 ? (
            <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg p-4 text-xs text-studio-muted">
              No shareable view, like, or subscriber milestones were found in the current snapshot. Refresh after YouTube metrics update.
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              <div className="space-y-2">
                <label htmlFor="celebration-milestone" className="text-xs font-semibold text-studio-ink">
                  Choose an achievement ({shareableMilestones.length} detected)
                </label>
                <select
                  id="celebration-milestone"
                  value={selectedMilestone?.id ?? ""}
                  onChange={(event) => handleMilestoneChange(event.target.value)}
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2.5 text-sm text-studio-ink outline-none focus:border-studio-accent"
                >
                  {shareableMilestones.map((milestone) => (
                    <option key={milestone.id} value={milestone.id}>
                      {milestone.label}
                    </option>
                  ))}
                </select>
                {selectedMilestone && (
                  <p className="rounded-xl border border-studio-emerald/30 bg-studio-emerald/5 px-3 py-2 text-xs text-studio-muted">
                    Current count:{" "}
                    <strong className="font-mono text-studio-ink">
                      {selectedMilestone.value.toLocaleString("en-US")}
                    </strong>
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label htmlFor="celebration-post" className="text-xs font-semibold text-studio-ink">
                  Your Community post
                </label>
                <textarea
                  id="celebration-post"
                  value={celebrationPost}
                  onChange={(event) => {
                    setCelebrationPost(event.target.value);
                    setCopyStatus(null);
                    setCopyError(null);
                  }}
                  rows={6}
                  className="w-full resize-y rounded-xl border border-studio-border bg-studio-bg px-3 py-2.5 text-sm leading-relaxed text-studio-ink outline-none focus:border-studio-accent"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCelebration}
                    disabled={!celebrationPost.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-3.5 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy post
                  </button>
                  <a
                    href={communityUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-xs font-semibold text-studio-ink hover:border-studio-accent"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Open YouTube Community
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                {copyStatus && (
                  <p role="status" className="text-xs text-studio-emerald">{copyStatus}</p>
                )}
                {copyError && (
                  <p role="alert" className="text-xs text-studio-rose">{copyError}</p>
                )}
                <p className="text-[11px] text-studio-muted">
                  YouTube posting is manual; this tool prepares and copies the post for you.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Stamp Vault Categories */}
        {(["subscribers", "views", "uploads"] as StampCategory[]).map((category) => {
          const meta = CATEGORY_META[category];
          const Icon = meta.icon;
          const items = groupedStamps[category];
          const unlockedInGroup = items.filter((s) => s.unlocked).length;

          return (
            <section
              key={category}
              className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-studio-border bg-studio-bg text-studio-accent">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-studio-ink">{meta.title}</h3>
                    <p className="text-xs text-studio-muted">{meta.subtitle}</p>
                  </div>
                </div>

                <span className="rounded-full border border-studio-border bg-studio-bg px-3 py-1 text-xs font-mono font-semibold text-studio-ink tabular-nums">
                  {unlockedInGroup} / {items.length} stamped
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
                {items.map((stamp) => {
                  const tone = stamp.unlocked ? TONE_STYLES[stamp.tone] : TONE_STYLES.muted;
                  return (
                    <div
                      key={stamp.id}
                      className={`relative rounded-2xl border p-4 flex flex-col justify-between gap-4 transition ${
                        stamp.unlocked
                          ? `${tone.border} ${tone.bg}`
                          : "border-studio-border bg-studio-bg/60 opacity-75"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-studio-ink truncate">
                            {stamp.rankTitle}
                          </p>
                          <p className="text-[11px] text-studio-muted">{stamp.thresholdLabel}</p>
                        </div>

                        {stamp.unlocked ? (
                          <BadgeCheck className={`h-4 w-4 shrink-0 ${tone.text}`} />
                        ) : (
                          <Lock className="h-4 w-4 shrink-0 text-studio-muted" />
                        )}
                      </div>

                      {/* Visual Stamp Seal */}
                      <div className="flex items-center justify-center py-1">
                        <div
                          className={`inline-flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-3 py-2 text-center ${
                            stamp.unlocked
                              ? `${tone.ring} -rotate-3 font-extrabold`
                              : "border-studio-border text-studio-muted"
                          }`}
                        >
                          <span className="text-[9px] uppercase tracking-widest opacity-80">
                            {stamp.unlocked ? "Stamped" : "Locked"}
                          </span>
                          <span className="text-xs font-bold tracking-wide">{stamp.stampLabel}</span>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-mono text-studio-muted tabular-nums">
                          <span>{stamp.unlocked ? "Achieved" : "Progress"}</span>
                          <span>{stamp.unlocked ? "100%" : `${stamp.progressPct}%`}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-studio-elevated">
                          <div
                            className={`h-full rounded-full transition-all ${
                              stamp.unlocked ? "bg-studio-emerald" : "bg-studio-muted/50"
                            }`}
                            style={{ width: `${stamp.unlocked ? 100 : stamp.progressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </main>
    </StudioShell>
  );
}
