"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Film,
  Loader2,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { ChannelAnalyticsDashboard } from "@/components/ChannelAnalyticsDashboard";
import { ChannelAuditCard } from "@/components/ChannelAuditCard";
import { ChannelDiagnosticsGrid } from "@/components/ChannelDiagnosticsGrid";
import { PlatformConnectPrompt } from "@/components/PlatformConnectPrompt";
import { PlatformTabs } from "@/components/PlatformTabs";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { StudioShell } from "@/components/StudioShell";
import {
  DataLoadingState,
  StudioLoadingState,
} from "@/components/LoadingState";
import { api } from "@/lib/api";
import { computeFormatMetrics, getTitleLimitForVideo } from "@/lib/formatMetrics";
import {
  buildInstagramChannelSnapshot,
  buildInstagramImprovementDiagnostics,
  cleanInstagramHandle,
  type ChannelDiagnosticItem,
} from "@/lib/instagramAnalytics";
import type { CreatorPlatform } from "@/lib/platformConfig";
import { useAppDispatch } from "@/store/hooks";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";
import { refreshProjectRuns, upsertRun } from "@/store/workspaceSlice";
import { GenerationRunResponse } from "@/types/api";

type ChannelSectionTab = "overview" | "improvements";

export default function ChannelAnalyticsPage() {
  const dispatch = useAppDispatch();
  const {
    user,
    channel,
    snapshot,
    instagramOverview,
    loadingInstagram,
    runs,
    aiStatus,
    loading,
    loadingSnapshot,
    error: workspaceError,
  } = useStudioWorkspace();

  const latestAuditFromRuns = useMemo(
    () => runs.find((r) => r.channelAudit != null) ?? null,
    [runs]
  );
  const [generatedAuditRun, setGeneratedAuditRun] = useState<GenerationRunResponse | null>(null);
  const auditRun = generatedAuditRun ?? latestAuditFromRuns;

  const [activeTab, setActiveTab] = useState<ChannelSectionTab>("overview");
  const [platform, setPlatform] = useState<CreatorPlatform>("youtube");
  const [runningAudit, setRunningAudit] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<string>("IDLE");
  const [localError, setLocalError] = useState<string | null>(null);
  const error = localError ?? workspaceError;

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#instagram") {
      setPlatform("instagram");
    }
  }, []);

  const igSnapshot = useMemo(
    () =>
      instagramOverview?.connected
        ? buildInstagramChannelSnapshot(instagramOverview)
        : null,
    [instagramOverview]
  );
  const igDiagnostics = useMemo(
    () => buildInstagramImprovementDiagnostics(instagramOverview),
    [instagramOverview]
  );
  const igHandle = cleanInstagramHandle(instagramOverview?.username);

  const handleRunChannelImprovements = async () => {
    if (!channel) return;
    setLocalError(null);
    setActiveTab("improvements");
    setRunningAudit(true);
    setPipelineStage("STAGE:EXTRACTING");
    try {
      await api.streamGenerate(
        {
          projectId: channel.id,
          mode: "CHANNEL_AUDIT",
          youtubeUrl: channel.youtubeUrl || undefined,
          tone: channel.defaultTone,
          model: aiStatus?.primaryModel,
        },
        {
          onStage: (stage) => setPipelineStage(stage),
          onDone: (run) => {
            setPipelineStage("DONE");
            setGeneratedAuditRun(run);
            dispatch(upsertRun(run));
            void dispatch(refreshProjectRuns(channel.id));
          },
          onError: (msg) => {
            setLocalError(msg);
            setPipelineStage("IDLE");
          },
        }
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Channel improvement analysis failed");
      setPipelineStage("IDLE");
    } finally {
      setRunningAudit(false);
    }
  };

  // Compute live diagnostic Areas of Improvement from fetched channel catalog
  const diagnostics = useMemo<ChannelDiagnosticItem[]>(() => {
    if (!snapshot || snapshot.videos.length === 0) return [];
    const items: ChannelDiagnosticItem[] = [];

    const truncated = snapshot.videos.filter((v) => v.titleLength > getTitleLimitForVideo(v));
    if (truncated.length > 0) {
      items.push({
        area: "Mobile Title Truncation",
        severity: truncated.length >= 4 ? "high" : "medium",
        finding: `${truncated.length} of ${snapshot.videoCount} recent uploads exceed format limits (<=60ch Long / <=50ch Shorts) and clip on mobile feeds.`,
        recommendation: "Shorten Long titles to <=60ch and Shorts hook titles to <=50ch with the curiosity payoff upfront.",
        actionHref: "/video-analytics",
        actionLabel: "Fix Titles in Content Analytics",
      });
    } else {
      items.push({
        area: "Mobile Title Length",
        severity: "good",
        finding: "All recent titles fit cleanly within mobile limits (<=60ch Long / <=50ch Shorts).",
        recommendation: "Keep testing sharper curiosity-gap hooks while staying inside format length limits.",
      });
    }

    if (snapshot.shortsCount === 0 && snapshot.longFormCount > 0) {
      items.push({
        area: "Shorts Reach & Discovery Funnel",
        severity: "high",
        finding: "0 Shorts detected in your latest catalog; you are missing YouTube's widest non-subscriber reach feed.",
        recommendation: "Clip 2–3 high-intensity 15–35s vertical moments from your top long-form videos and link them back via Related Video to multiply channel reach.",
        actionHref: "/video-analytics",
        actionLabel: "Open Content Analytics",
      });
    } else if (snapshot.longFormCount === 0 && snapshot.shortsCount > 0) {
      items.push({
        area: "Long-Form Watch-Time & Browse Reach",
        severity: "medium",
        finding: "Catalog is 100% Shorts — viewers discover quickly, but watch hours and browse recommendations compound faster with 8–15m episodes.",
        recommendation: "Turn your highest-viewed Short topic into a full long-form video or compilation.",
      });
    }

    if (snapshot.averageDaysBetweenUploads > 10) {
      items.push({
        area: "Upload Cadence & Returning-Viewer Reach",
        severity: "medium",
        finding: `Average gap between uploads is ${snapshot.averageDaysBetweenUploads} days, which slows algorithm momentum.`,
        recommendation: "Target at least 1 anchor video + 2 Shorts per week so returning viewers trigger stronger Home-feed reach.",
      });
    }

    const longMetrics = computeFormatMetrics(snapshot.videos.filter((v) => !v.shortVideo), "long");
    const shortMetrics = computeFormatMetrics(snapshot.videos.filter((v) => v.shortVideo), "short");
    const underperformers = snapshot.videos.filter((v) => {
      const fmtAvg = v.shortVideo ? shortMetrics.avgViews : longMetrics.avgViews;
      return fmtAvg > 0 && v.views < fmtAvg * 0.5;
    });
    if (underperformers.length > 0) {
      items.push({
        area: "Low-Reach Uploads (<50% Format Avg)",
        severity: "high",
        finding: `${underperformers.length} upload(s) sit below 50% of their own format average (Long ${Math.round(longMetrics.avgViews).toLocaleString()} / Shorts ${Math.round(shortMetrics.avgViews).toLocaleString()}).`,
        recommendation: "Regenerate titles + upgrade thumbnails in Thumbnail Studio to trigger a fresh wave of Suggested & Browse impressions.",
        actionHref: `/videos/${underperformers[0].videoId}`,
        actionLabel: "Boost Reach on Lowest Video",
      });
    }

    if (!snapshot.channelDescription || snapshot.channelDescription.trim().length < 60) {
      items.push({
        area: "Channel Search & Discovery Bio",
        severity: "medium",
        finding: "Channel description is missing or very short, weakening YouTube search reach for your niche.",
        recommendation: "Add a keyword-rich bio, upload schedule, and value proposition to rank higher in channel & topic search.",
      });
    }

    return items;
  }, [snapshot]);

  if (loading) {
    return <StudioLoadingState />;
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Channel Analytics & Areas of Improvement"
      pageSubtitle={
        channel
          ? `${snapshot?.channelTitle || channel.title}${igHandle ? ` • IG @${igHandle}` : ""}`
          : igHandle
          ? `IG @${igHandle}`
          : "Connect a channel"
      }
      headerActions={
        <Link
          href={platform === "instagram" ? "/video-analytics#instagram" : "/video-analytics"}
          className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent"
        >
          <Film className="h-3.5 w-3.5 text-studio-accent" />
          Content Analytics
          <ArrowRight className="h-3 w-3" />
        </Link>
      }
    >
      <main className="mx-auto w-full max-w-[1440px] px-3 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
        <PlatformTabs
          platform={platform}
          onChange={setPlatform}
          youtubeBadge={channel ? `${snapshot?.videoCount ?? 0} videos` : null}
          instagramBadge={
            instagramOverview?.connected ? (igHandle ? `@${igHandle}` : "Connected") : null
          }
          youtubePanel={
            !channel ? (
              <PlatformConnectPrompt
                platform="youtube"
                featureName="channel overview graphs and growth diagnostics"
              />
            ) : (
              <>
                <SegmentedTabs
                  label="YouTube channel analytics sections"
                  value={activeTab}
                  onChange={setActiveTab}
                  fullWidthOnMobile
                  items={[
                    {
                      id: "overview",
                      label: "Overview & Graphs",
                      icon: <TrendingUp className="h-3.5 w-3.5" />,
                      tone: "accent",
                    },
                    {
                      id: "improvements",
                      label: "Areas of Improvement",
                      icon: <Target className="h-3.5 w-3.5" />,
                      badge:
                        diagnostics.filter((d) => d.severity !== "good").length || undefined,
                      tone: "amber",
                    },
                  ]}
                />

                {error && (
                  <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
                    {error}
                  </div>
                )}

                {runningAudit && (
                  <div className="rounded-2xl border border-studio-amber/40 bg-studio-surface p-4 flex items-center gap-3 text-xs">
                    <Loader2 className="h-4 w-4 animate-spin text-studio-amber shrink-0" />
                    <span>
                      Running AI Channel Audit ({pipelineStage}) to find engagement blockers, bio
                      improvements, and subscriber growth ideas...
                    </span>
                  </div>
                )}

                {activeTab === "overview" && (
                  <>
                    {loadingSnapshot && !snapshot ? (
                      <DataLoadingState label="Loading channel analytics..." />
                    ) : snapshot ? (
                      <ChannelAnalyticsDashboard snapshot={snapshot} showVideoList={false} />
                    ) : null}

                    {snapshot && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-studio-amber/40 bg-studio-surface px-5 py-4">
                        <div className="space-y-0.5">
                          <p className="inline-flex items-center gap-2 text-sm font-bold text-studio-ink">
                            <Target className="h-4 w-4 text-studio-amber" />
                            Next Step: Fix{" "}
                            {diagnostics.filter((d) => d.severity !== "good").length} Highlighted
                            Growth Opportunities
                          </p>
                          <p className="text-xs text-studio-muted">
                            See beginner-friendly title, hook, and cadence improvements in Areas of
                            Improvement.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab("improvements")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-studio-amber px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90"
                        >
                          View Improvements
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </>
                )}

                {activeTab === "improvements" && (
                  <div className="space-y-6">
                    <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="text-base font-bold text-studio-ink inline-flex items-center gap-2">
                            <Target className="h-4 w-4 text-studio-amber" />
                            Channel Areas of Improvement (Catalog Diagnostics)
                          </h2>
                          <p className="text-xs text-studio-muted">
                            Data-driven gaps identified directly from your YouTube uploads and
                            viewer engagement metrics.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={runningAudit}
                          onClick={handleRunChannelImprovements}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {auditRun?.channelAudit
                            ? "Run AI Improvement Audit Again"
                            : "Generate Full AI Improvement Plan"}
                        </button>
                      </div>

                      <ChannelDiagnosticsGrid items={diagnostics} />
                    </section>

                    {auditRun?.channelAudit ? (
                      <ChannelAuditCard audit={auditRun.channelAudit} />
                    ) : (
                      <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface/60 p-8 text-center space-y-3">
                        <Sparkles className="h-7 w-7 text-studio-accent mx-auto" />
                        <h3 className="text-sm font-bold text-studio-ink">
                          Run Deep AI Channel Improvement Audit
                        </h3>
                        <p className="text-xs text-studio-muted max-w-lg mx-auto">
                          Click Generate Full AI Improvement Plan above for bio/banner rewrites,
                          comment engagement prompts, and ideas to grow views and subscribers.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </>
            )
          }
          instagramPanel={
            loadingInstagram && !instagramOverview ? (
              <DataLoadingState label="Loading Instagram account analytics..." />
            ) : !instagramOverview?.connected || !igSnapshot ? (
              <PlatformConnectPrompt
                platform="instagram"
                featureName="follower growth, Reel play graphs, and engagement tips"
              />
            ) : (
              <>
                <SegmentedTabs
                  label="Instagram channel analytics sections"
                  value={activeTab}
                  onChange={setActiveTab}
                  fullWidthOnMobile
                  items={[
                    {
                      id: "overview",
                      label: "Overview & Graphs",
                      icon: <TrendingUp className="h-3.5 w-3.5" />,
                      tone: "fuchsia",
                    },
                    {
                      id: "improvements",
                      label: "Areas of Improvement",
                      icon: <Target className="h-3.5 w-3.5" />,
                      badge:
                        igDiagnostics.filter((d) => d.severity !== "good").length || undefined,
                      tone: "amber",
                    },
                  ]}
                />

                {activeTab === "overview" && (
                  <>
                    <ChannelAnalyticsDashboard
                      snapshot={igSnapshot}
                      platform="instagram"
                      instagramOverview={instagramOverview}
                      showVideoList={false}
                    />

                    {igDiagnostics.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-fuchsia-500/35 bg-studio-surface px-5 py-4">
                        <div className="space-y-0.5">
                          <p className="inline-flex items-center gap-2 text-sm font-bold text-studio-ink">
                            <Target className="h-4 w-4 text-fuchsia-400" />
                            Next Step: Review{" "}
                            {igDiagnostics.filter((d) => d.severity !== "good").length} Instagram
                            Engagement Tips
                          </p>
                          <p className="text-xs text-studio-muted">
                            Inspect Reel hook length checks, Reels frequency, and cross-posting
                            wins in Areas of Improvement.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab("improvements")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500"
                        >
                          View Improvements
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </>
                )}

                {activeTab === "improvements" && (
                  <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-studio-ink inline-flex items-center gap-2">
                          <Target className="h-4 w-4 text-fuchsia-400" />
                          Instagram Areas of Improvement
                        </h2>
                        <p className="text-xs text-studio-muted">
                          Actionable recommendations from your live Instagram Reels views, likes,
                          comments, and opening caption hooks.
                        </p>
                      </div>
                      <Link
                        href="/shorts-queue"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500"
                      >
                        Create 9:16 Reel in Shorts Queue
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                    <ChannelDiagnosticsGrid
                      items={igDiagnostics}
                      actionTextClassName="text-fuchsia-300"
                    />
                  </section>
                )}
              </>
            )
          }
        />
      </main>
    </StudioShell>
  );
}
