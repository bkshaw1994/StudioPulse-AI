"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Eye,
  Film,
  Loader2,
  Sparkles,
  Target,
  TrendingUp,
  Tv,
  Wrench,
} from "lucide-react";
import { ChannelAnalyticsDashboard } from "@/components/ChannelAnalyticsDashboard";
import { ChannelAuditCard } from "@/components/ChannelAuditCard";
import { Navbar } from "@/components/Navbar";
import { api, getStoredToken } from "@/lib/api";
import {
  AiStatusResponse,
  ChannelSnapshotDto,
  GenerationRunResponse,
  ProjectResponse,
  UserSummary,
} from "@/types/api";

type ChannelSectionTab = "overview" | "improvements";

interface ImprovementDiagnostic {
  area: string;
  severity: "high" | "medium" | "good";
  finding: string;
  recommendation: string;
  actionHref?: string;
  actionLabel?: string;
}

export default function ChannelAnalyticsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [channel, setChannel] = useState<ProjectResponse | null>(null);
  const [snapshot, setSnapshot] = useState<ChannelSnapshotDto | null>(null);
  const [auditRun, setAuditRun] = useState<GenerationRunResponse | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);

  const [activeTab, setActiveTab] = useState<ChannelSectionTab>("overview");
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [runningAudit, setRunningAudit] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<string>("IDLE");
  const [error, setError] = useState<string | null>(null);

  const fetchSnapshot = useCallback(async (projectId: string, url?: string) => {
    setLoadingSnapshot(true);
    try {
      const fresh = await api.getChannelAnalytics(projectId, url);
      setSnapshot(fresh);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh channel analytics");
    } finally {
      setLoadingSnapshot(false);
    }
  }, []);

  useEffect(() => {
    if (!getStoredToken()) {
      router.replace("/login");
      return;
    }

    const load = async () => {
      const [me, myChannel, ai] = await Promise.all([
        api.me(),
        api.getMyChannel(),
        api.getAiStatus(),
      ]);
      setUser(me);
      setChannel(myChannel);
      setAiStatus(ai);

      if (myChannel) {
        const runs = await api.listProjectRuns(myChannel.id);
        const latestAudit = runs.find((r) => r.channelAudit != null) ?? null;
        setAuditRun(latestAudit);

        const snapRun = runs.find((r) => r.channelSnapshot != null);
        if (snapRun?.channelSnapshot) {
          setSnapshot(snapRun.channelSnapshot);
        } else if (myChannel.youtubeUrl) {
          void fetchSnapshot(myChannel.id, myChannel.youtubeUrl);
        }
      }
    };

    load()
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load Channel Analytics"))
      .finally(() => setLoading(false));
  }, [router, fetchSnapshot]);

  const handleRunChannelImprovements = async () => {
    if (!channel) return;
    setError(null);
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
            setAuditRun(run);
            if (run.channelSnapshot) {
              setSnapshot(run.channelSnapshot);
            }
          },
          onError: (msg) => {
            setError(msg);
            setPipelineStage("IDLE");
          },
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Channel improvement analysis failed");
      setPipelineStage("IDLE");
    } finally {
      setRunningAudit(false);
    }
  };

  // Compute live diagnostic Areas of Improvement from fetched channel catalog
  const diagnostics = useMemo<ImprovementDiagnostic[]>(() => {
    if (!snapshot || snapshot.videos.length === 0) return [];
    const items: ImprovementDiagnostic[] = [];

    const truncated = snapshot.videos.filter((v) => v.titleLength > 60);
    if (truncated.length > 0) {
      items.push({
        area: "Mobile Title Truncation",
        severity: truncated.length >= 4 ? "high" : "medium",
        finding: `${truncated.length} of ${snapshot.videoCount} recent videos exceed 60 characters and get cut off on YouTube mobile feeds.`,
        recommendation: "Shorten titles to 45–58 characters with the main hook front-loaded in the first 5 words.",
        actionHref: "/video-analytics",
        actionLabel: "Fix Titles in Content Analytics",
      });
    } else {
      items.push({
        area: "Mobile Title Length",
        severity: "good",
        finding: "All recent titles fit cleanly within 60 characters on mobile screens.",
        recommendation: "Keep testing sharper curiosity-gap hooks while holding <= 60 characters to protect Browse & Suggested CTR.",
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

    const underperformers = snapshot.videos.filter((v) => v.views < snapshot.averageViews * 0.5);
    if (underperformers.length > 0) {
      items.push({
        area: "Low-Reach Videos (<50% Channel Avg)",
        severity: "high",
        finding: `${underperformers.length} video(s) are getting under 50% of your channel average (${Math.round(snapshot.averageViews).toLocaleString()} views).`,
        recommendation: "Refresh titles + upgrade thumbnails in Thumbnail Studio to trigger a fresh wave of Suggested & Browse impressions.",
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
    return (
      <div className="min-h-screen bg-studio-bg flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-studio-accent" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-studio-bg text-studio-ink flex flex-col">
      <Navbar user={user} aiConfigured={aiStatus?.configured} />

      {/* Header Strip */}
      <div className="border-b border-studio-border bg-studio-surface/75">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-muted hover:border-studio-accent hover:text-studio-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Channel Studio
            </Link>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-studio-emerald" />
              <h1 className="text-sm font-bold text-studio-ink">Channel Analytics &amp; Improvements</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/video-analytics"
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent"
            >
              <Film className="h-3.5 w-3.5 text-studio-accent" />
              Go to Content Analytics
              <ArrowRight className="h-3 w-3" />
            </Link>
            {channel && (
              <button
                type="button"
                disabled={runningAudit}
                onClick={handleRunChannelImprovements}
                className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
              >
                {runningAudit ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Analyzing Improvements...</span>
                  </>
                ) : (
                  <>
                    <Wrench className="h-3.5 w-3.5" />
                    <span>Analyze Areas of Improvement</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
        {!channel ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface p-10 text-center space-y-3">
            <Tv className="h-8 w-8 text-studio-accent mx-auto" />
            <h2 className="text-base font-bold text-studio-ink">No YouTube Channel Connected</h2>
            <p className="text-xs text-studio-muted">
              Connect your YouTube channel on the Channel Studio page first to unlock channel analytics and areas of improvement.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink"
            >
              Connect YouTube Channel
            </Link>
          </div>
        ) : (
          <>
            {/* Channel Section Option Tabs: Channel Graphs Overview vs Areas of Improvement */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-2xl border border-studio-border bg-studio-surface p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("overview")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    activeTab === "overview"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  Channel Overview &amp; Graphs
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("improvements")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    activeTab === "improvements"
                      ? "bg-studio-amber text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  <Target className="h-3.5 w-3.5" />
                  Channel Areas of Improvement
                  {diagnostics.filter((d) => d.severity !== "good").length > 0 && (
                    <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] font-bold">
                      {diagnostics.filter((d) => d.severity !== "good").length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
                {error}
              </div>
            )}

            {runningAudit && (
              <div className="rounded-2xl border border-studio-amber/40 bg-studio-surface p-4 flex items-center gap-3 text-xs">
                <Loader2 className="h-4 w-4 animate-spin text-studio-amber shrink-0" />
                <span>
                  Running AI Channel Audit ({pipelineStage}) to identify channel areas of improvement,
                  comment/like boosters, and subscriber growth ideas...
                </span>
              </div>
            )}

            {activeTab === "overview" && (
              <>
                {loadingSnapshot && !snapshot ? (
                  <div className="flex min-h-[300px] items-center justify-center rounded-2xl border border-studio-border bg-studio-surface">
                    <Loader2 className="h-7 w-7 animate-spin text-studio-accent" />
                  </div>
                ) : snapshot ? (
                  <ChannelAnalyticsDashboard
                    snapshot={snapshot}
                    refreshing={loadingSnapshot}
                    onRefresh={() => fetchSnapshot(channel.id, channel.youtubeUrl || undefined)}
                    showVideoList={false}
                  />
                ) : null}

                {/* Always-Visible "Areas of Improvement" Section (How to Improve Channel Reach) */}
                {snapshot && (
                  <section className="rounded-2xl border border-studio-amber/40 bg-studio-surface p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-studio-ink inline-flex items-center gap-2">
                          <Target className="h-4 w-4 text-studio-amber" />
                          Areas of Improvement &mdash; How to Improve Channel Reach
                        </h2>
                        <p className="text-xs text-studio-muted">
                          Actionable reach blockers and AI-recommended growth plays to expand impressions, Home-feed clicks, and new viewer discovery.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab("improvements")}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-studio-amber/40 bg-studio-amber/10 px-3 py-1.5 text-xs font-semibold text-studio-amber hover:bg-studio-amber/20"
                        >
                          Full Audit &amp; Profile Fixes
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {diagnostics.length > 0 && (
                      <div className="grid gap-3 md:grid-cols-2">
                        {diagnostics.map((item, idx) => (
                          <div
                            key={idx}
                            className={`rounded-xl border p-4 space-y-2 ${
                              item.severity === "high"
                                ? "border-studio-rose/40 bg-studio-rose/5"
                                : item.severity === "medium"
                                ? "border-studio-amber/40 bg-studio-amber/5"
                                : "border-studio-emerald/40 bg-studio-emerald/5"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-studio-ink inline-flex items-center gap-1.5">
                                {item.severity === "good" ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-studio-emerald" />
                                ) : (
                                  <AlertTriangle
                                    className={`h-3.5 w-3.5 ${
                                      item.severity === "high" ? "text-studio-rose" : "text-studio-amber"
                                    }`}
                                  />
                                )}
                                {item.area}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  item.severity === "high"
                                    ? "bg-studio-rose/15 text-studio-rose"
                                    : item.severity === "medium"
                                    ? "bg-studio-amber/15 text-studio-amber"
                                    : "bg-studio-emerald/15 text-studio-emerald"
                                }`}
                              >
                                {item.severity === "good" ? "Healthy" : `${item.severity} priority`}
                              </span>
                            </div>
                            <p className="text-xs text-studio-ink/90">{item.finding}</p>
                            <p className="text-xs text-studio-muted">
                              <strong className="text-studio-ink">How to improve reach:</strong> {item.recommendation}
                            </p>
                            {item.actionHref && item.actionLabel && (
                              <Link
                                href={item.actionHref}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-studio-accent hover:underline pt-1"
                              >
                                {item.actionLabel}
                                <ArrowRight className="h-3 w-3" />
                              </Link>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {auditRun?.channelAudit?.growthPlaybook?.increaseViewsIdeas && (
                      <div className="rounded-xl border border-studio-pulse/35 bg-studio-bg p-4 space-y-2">
                        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-pulse">
                          <Eye className="h-3.5 w-3.5" />
                          AI Reach Expansion Ideas for Your Channel
                        </p>
                        <ul className="list-disc pl-5 space-y-1 text-xs text-studio-ink/90">
                          {auditRun.channelAudit.growthPlaybook.increaseViewsIdeas.map((idea, i) => (
                            <li key={i}>{idea}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                )}
              </>
            )}

            {activeTab === "improvements" && (
              <div className="space-y-6">
                {/* Live Channel Diagnostics */}
                <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-studio-ink inline-flex items-center gap-2">
                        <Target className="h-4 w-4 text-studio-amber" />
                        Channel Areas of Improvement (Catalog Diagnostics)
                      </h2>
                      <p className="text-xs text-studio-muted">
                        Data-driven gaps identified directly from your fetched YouTube channel catalog and upload metrics.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={runningAudit}
                      onClick={handleRunChannelImprovements}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {auditRun?.channelAudit ? "Refresh AI Improvement Audit" : "Generate Full AI Improvement Plan"}
                    </button>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    {diagnostics.map((item, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl border p-4 space-y-2 ${
                          item.severity === "high"
                            ? "border-studio-rose/40 bg-studio-rose/5"
                            : item.severity === "medium"
                            ? "border-studio-amber/40 bg-studio-amber/5"
                            : "border-studio-emerald/40 bg-studio-emerald/5"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-studio-ink inline-flex items-center gap-1.5">
                            {item.severity === "good" ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-studio-emerald" />
                            ) : (
                              <AlertTriangle
                                className={`h-3.5 w-3.5 ${
                                  item.severity === "high" ? "text-studio-rose" : "text-studio-amber"
                                }`}
                              />
                            )}
                            {item.area}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              item.severity === "high"
                                ? "bg-studio-rose/15 text-studio-rose"
                                : item.severity === "medium"
                                ? "bg-studio-amber/15 text-studio-amber"
                                : "bg-studio-emerald/15 text-studio-emerald"
                            }`}
                          >
                            {item.severity === "good" ? "Healthy" : `${item.severity} priority`}
                          </span>
                        </div>
                        <p className="text-xs text-studio-ink/90">{item.finding}</p>
                        <p className="text-xs text-studio-muted">
                          <strong className="text-studio-ink">Fix:</strong> {item.recommendation}
                        </p>
                        {item.actionHref && item.actionLabel && (
                          <Link
                            href={item.actionHref}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-studio-accent hover:underline pt-1"
                          >
                            {item.actionLabel}
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Deep AI Channel Improvement Audit */}
                {auditRun?.channelAudit ? (
                  <ChannelAuditCard audit={auditRun.channelAudit} />
                ) : (
                  <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface/60 p-8 text-center space-y-3">
                    <Sparkles className="h-7 w-7 text-studio-accent mx-auto" />
                    <h3 className="text-sm font-bold text-studio-ink">
                      Run Deep AI Channel Improvement Audit
                    </h3>
                    <p className="text-xs text-studio-muted max-w-lg mx-auto">
                      Click Generate Full AI Improvement Plan above to get AI-diagnosed critical gaps, channel bio/banner rewrites, comment engagement scripts, and ideas to grow views, likes, and subscribers.
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
