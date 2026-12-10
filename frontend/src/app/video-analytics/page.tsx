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
  ExternalLink,
  Eye,
  Film,
  Flame,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  ThumbsUp,
  TrendingUp,
  Tv,
  Wand2,
} from "lucide-react";
import { PaginationBar } from "@/components/PaginationBar";
import { StudioShell } from "@/components/StudioShell";
import { api, getStoredToken } from "@/lib/api";
import { paginateItems } from "@/lib/pagination";
import {
  AiStatusResponse,
  ChannelSnapshotDto,
  ChannelVideoDto,
  GenerationRunResponse,
  ProjectResponse,
  UserSummary,
} from "@/types/api";

type SortKey = "newest" | "most_viewed" | "least_viewed" | "most_engaged" | "highest_rate";
type FilterMode = "all" | "needs_improvement" | "outperforming";
type SectionView = "both" | "long" | "short";

export default function VideoAnalyticsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [channel, setChannel] = useState<ProjectResponse | null>(null);
  const [snapshot, setSnapshot] = useState<ChannelSnapshotDto | null>(null);
  const [auditRun, setAuditRun] = useState<GenerationRunResponse | null>(null);
  const [runningReachPlan, setRunningReachPlan] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [sectionView, setSectionView] = useState<SectionView>("both");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [sortBy, setSortBy] = useState<SortKey>("newest");

  const refreshVideos = useCallback(async (projectId: string, url?: string) => {
    setRefreshing(true);
    setError(null);
    try {
      const fresh = await api.getChannelAnalytics(projectId, url);
      setSnapshot(fresh);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch video analytics");
    } finally {
      setRefreshing(false);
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
          if (myChannel.youtubeUrl) {
            void refreshVideos(myChannel.id, myChannel.youtubeUrl);
          }
        } else if (myChannel.youtubeUrl) {
          await refreshVideos(myChannel.id, myChannel.youtubeUrl);
        }
      }
    };

    load()
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load Video Analytics"))
      .finally(() => setLoading(false));
  }, [router, refreshVideos]);

  const videos = useMemo(() => snapshot?.videos ?? [], [snapshot]);
  const avgViews = Math.max(1, snapshot?.averageViews ?? 1);

  const stats = useMemo(() => {
    if (videos.length === 0) {
      return {
        outperformingCount: 0,
        needsWorkCount: 0,
        avgEngagementPct: 0,
        truncatedTitles: 0,
        topPerformer: null as (typeof videos)[0] | null,
        lowestPerformer: null as (typeof videos)[0] | null,
      };
    }

    const outperforming = videos.filter((v) => v.views >= avgViews);
    const needsWork = videos.filter((v) => v.views < avgViews || v.titleLength > 60);
    const totalRatings = videos.reduce((acc, v) => acc + v.ratingCount, 0);
    const totalViews = videos.reduce((acc, v) => acc + v.views, 0);
    const avgEng = totalViews > 0 ? (totalRatings / totalViews) * 100 : 0;
    const truncated = videos.filter((v) => v.titleLength > 60).length;

    const sortedByViews = [...videos].sort((a, b) => b.views - a.views);
    return {
      outperformingCount: outperforming.length,
      needsWorkCount: needsWork.length,
      avgEngagementPct: Math.round(avgEng * 100) / 100,
      truncatedTitles: truncated,
      topPerformer: sortedByViews[0] ?? null,
      lowestPerformer: sortedByViews[sortedByViews.length - 1] ?? null,
    };
  }, [videos, avgViews]);

  const filterAndSortVideos = useCallback(
    (source: ChannelVideoDto[]) => {
      const q = searchQuery.trim().toLowerCase();
      const list = source.filter((v) => {
        if (filterMode === "outperforming" && v.views < avgViews) return false;
        if (filterMode === "needs_improvement" && v.views >= avgViews && v.titleLength <= 60) return false;
        if (q && !v.title.toLowerCase().includes(q)) return false;
        return true;
      });

      return [...list].sort((a, b) => {
        switch (sortBy) {
          case "most_viewed":
            return b.views - a.views;
          case "least_viewed":
            return a.views - b.views;
          case "most_engaged":
            return b.ratingCount - a.ratingCount;
          case "highest_rate": {
            const rateA = a.views > 0 ? a.ratingCount / a.views : 0;
            const rateB = b.views > 0 ? b.ratingCount / b.views : 0;
            return rateB - rateA;
          }
          case "newest":
          default:
            return (b.publishedAt || "").localeCompare(a.publishedAt || "");
        }
      });
    },
    [searchQuery, filterMode, sortBy, avgViews]
  );

  const rawLongVideos = useMemo(() => videos.filter((v) => !v.shortVideo), [videos]);
  const rawShortVideos = useMemo(() => videos.filter((v) => v.shortVideo), [videos]);

  const longVideos = useMemo(
    () => filterAndSortVideos(rawLongVideos),
    [filterAndSortVideos, rawLongVideos]
  );
  const shortVideos = useMemo(
    () => filterAndSortVideos(rawShortVideos),
    [filterAndSortVideos, rawShortVideos]
  );

  const maxRatings = useMemo(
    () => Math.max(1, ...videos.map((v) => v.ratingCount)),
    [videos]
  );

  const handleGenerateReachPlan = async () => {
    if (!channel) return;
    setError(null);
    setRunningReachPlan(true);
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
          onStage: () => {},
          onDone: (run) => {
            setAuditRun(run);
            if (run.channelSnapshot) setSnapshot(run.channelSnapshot);
          },
          onError: (msg) => setError(msg),
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate content reach plan");
    } finally {
      setRunningReachPlan(false);
    }
  };

  const contentReachImprovements = useMemo(() => {
    if (videos.length === 0) return [];
    const items: Array<{
      title: string;
      status: "high" | "medium" | "good";
      metric: string;
      howToImproveReach: string;
      targetVideoId?: string;
      ctaLabel?: string;
    }> = [];

    const avgRate = stats.avgEngagementPct;
    const hiddenGems = videos.filter((v) => {
      const rate = v.views > 0 ? (v.ratingCount / v.views) * 100 : 0;
      return rate >= avgRate && v.views < avgViews;
    });
    if (hiddenGems.length > 0) {
      const bestGem = [...hiddenGems].sort((a, b) => b.ratingCount - a.ratingCount)[0];
      items.push({
        title: "High-Engagement Videos Held Back by Packaging",
        status: "high",
        metric: `${hiddenGems.length} video(s) beat your avg engagement (${avgRate}%) but sit below ${Math.round(avgViews).toLocaleString()} views`,
        howToImproveReach:
          "Viewers who click these videos enjoy them — repackage their thumbnail + shorten the title to win more Browse & Suggested impressions.",
        targetVideoId: bestGem.videoId,
        ctaLabel: "Upgrade Packaging & Thumbnail",
      });
    }

    const longTitles = videos.filter((v) => v.titleLength > 60);
    if (longTitles.length > 0) {
      items.push({
        title: "Truncated Mobile Titles Cutting Off Hooks",
        status: longTitles.length >= 3 ? "high" : "medium",
        metric: `${longTitles.length} of ${videos.length} uploads exceed 60 chars`,
        howToImproveReach:
          "Put the high-curiosity payoff in the first 45–55 characters so mobile Home-feed scrollers read the entire hook without '...' cutoff.",
        targetVideoId: longTitles[0].videoId,
        ctaLabel: "Shorten First Long Title",
      });
    } else {
      items.push({
        title: "Mobile Title Length Discipline",
        status: "good",
        metric: "100% of titles <= 60 chars",
        howToImproveReach:
          "Titles fit cleanly on mobile; focus next on pairing non-redundant 2–3 word thumbnail text to maximize curiosity gap.",
      });
    }

    const shortsList = videos.filter((v) => v.shortVideo);
    const longList = videos.filter((v) => !v.shortVideo);
    const shortsAvg = shortsList.length
      ? Math.round(shortsList.reduce((s, v) => s + v.views, 0) / shortsList.length)
      : 0;
    const longAvg = longList.length
      ? Math.round(longList.reduce((s, v) => s + v.views, 0) / longList.length)
      : 0;

    if (shortsList.length === 0 && longList.length > 0) {
      items.push({
        title: "Missing Shorts Reach Amplifier",
        status: "high",
        metric: "0 Shorts in latest uploads",
        howToImproveReach:
          "Extract 2–3 15–35s vertical clips from your top long-form video and link them via Related Video to funnel new reach onto your channel.",
        targetVideoId: stats.topPerformer?.videoId,
        ctaLabel: "Extract Shorts from Top Video",
      });
    } else if (shortsList.length > 0 && longList.length > 0) {
      items.push({
        title: "Cross-Format Reach Bridge (Shorts ↔ Long-Form)",
        status: "medium",
        metric: `Shorts avg ${shortsAvg.toLocaleString()} views vs Long avg ${longAvg.toLocaleString()} views`,
        howToImproveReach:
          shortsAvg > longAvg
            ? "Your Shorts pull stronger top-of-funnel reach — attach Related Video links and pinned-comment CTAs pointing viewers to full episodes."
            : "Your Long-Form videos retain deep views — clip peak moments into Shorts teasers to bring fresh non-subscribers into your catalog.",
      });
    }

    const weakDesc = videos.filter((v) => !v.descriptionSnippet || v.descriptionSnippet.trim().length < 60);
    if (weakDesc.length > 0) {
      items.push({
        title: "Search SEO Descriptions & Chapters Gap",
        status: "medium",
        metric: `${weakDesc.length} video(s) have missing or short descriptions`,
        howToImproveReach:
          "Add keyword-rich first 2 sentences, 00:00-validated YouTube Chapters, and niche tags so Google & YouTube Search surface your videos longer.",
        targetVideoId: weakDesc[0].videoId,
        ctaLabel: "Generate SEO Description & Chapters",
      });
    }

    return items;
  }, [videos, stats, avgViews]);

  if (loading) {
    return (
      <div className="min-h-screen bg-studio-bg flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-studio-accent" />
      </div>
    );
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Content & Video Analytics"
      pageSubtitle={channel ? `${snapshot?.channelTitle || channel.title} • Per-Video Reach & Optimization` : "Per-Video Analytics"}
      headerActions={
        <>
          <Link
            href="/channel-analytics"
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-emerald"
          >
            <BarChart3 className="h-3.5 w-3.5 text-studio-emerald" />
            Channel Analytics
          </Link>
          {channel && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => refreshVideos(channel.id, channel.youtubeUrl || undefined)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-elevated px-3 py-1.5 text-xs font-semibold text-studio-ink hover:border-studio-accent disabled:opacity-50"
            >
              {refreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Refresh Videos
            </button>
          )}
        </>
      }
    >
      <main className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-6 space-y-6">
        {!channel ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface p-10 text-center space-y-3">
            <Tv className="h-8 w-8 text-studio-accent mx-auto" />
            <h2 className="text-base font-bold text-studio-ink">Connect Your Channel First</h2>
            <p className="text-xs text-studio-muted">
              Connect your YouTube channel in Channel Studio to inspect per-video analytics, engagement ratios, and AI improvements.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink"
            >
              Go to Channel Studio
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
                {error}
              </div>
            )}

            {/* Video-Focused KPI Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <VideoKpi
                label="Videos Analyzed"
                value={String(videos.length)}
                sub="Recent catalog"
                icon={<Film className="h-3.5 w-3.5 text-studio-accent" />}
              />
              <VideoKpi
                label="Outperforming Avg"
                value={String(stats.outperformingCount)}
                sub={`>= ${Math.round(avgViews).toLocaleString()} views`}
                icon={<TrendingUp className="h-3.5 w-3.5 text-studio-emerald" />}
              />
              <VideoKpi
                label="Needs Optimization"
                value={String(stats.needsWorkCount)}
                sub="Below avg or >60ch title"
                icon={<AlertTriangle className="h-3.5 w-3.5 text-studio-amber" />}
              />
              <VideoKpi
                label="Avg Engagement Rate"
                value={`${stats.avgEngagementPct}%`}
                sub="Ratings / Views"
                icon={<ThumbsUp className="h-3.5 w-3.5 text-studio-pulse" />}
              />
              <VideoKpi
                label="Truncated Titles"
                value={String(stats.truncatedTitles)}
                sub="Exceed 60 mobile chars"
                icon={<Flame className="h-3.5 w-3.5 text-studio-rose" />}
              />
            </div>

            {/* Per-Video Graphs */}
            {videos.length > 0 && (
              <div className="grid gap-5 lg:grid-cols-2">
                {/* Graph A: Engagement Ratings Comparison */}
                <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-studio-ink">
                      Engagement (Ratings) by Video
                    </h2>
                    <p className="text-[11px] text-studio-muted">
                      Compares viewer rating volume across recent uploads
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    {[...videos]
                      .sort((a, b) => b.ratingCount - a.ratingCount)
                      .slice(0, 6)
                      .map((v) => {
                        const pct = Math.max(5, Math.round((v.ratingCount / maxRatings) * 100));
                        const rate = v.views > 0 ? ((v.ratingCount / v.views) * 100).toFixed(1) : "0.0";
                        return (
                          <Link
                            key={v.videoId}
                            href={`/videos/${v.videoId}`}
                            className="block space-y-1 group"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="truncate font-medium text-studio-ink group-hover:text-studio-accent">
                                {v.title}
                              </span>
                              <span className="shrink-0 font-mono text-studio-pulse">
                                {v.ratingCount.toLocaleString()} ({rate}%)
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full border border-studio-border bg-studio-bg">
                              <div
                                className="h-full rounded-full bg-studio-pulse transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </Link>
                        );
                      })}
                  </div>
                </section>

                {/* Graph B: Best vs Lowest Performer Action Cards + Title Length Diagnostics */}
                <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-studio-ink">
                      Top Performer vs. Highest-Upside Fix
                    </h2>
                    <p className="text-[11px] text-studio-muted">
                      Click either video to inspect detailed suggestions, AI thumbnails, or direct updates
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {stats.topPerformer && (
                      <Link
                        href={`/videos/${stats.topPerformer.videoId}`}
                        className="rounded-xl border border-studio-emerald/40 bg-studio-emerald/5 p-3.5 space-y-2 hover:border-studio-emerald transition"
                      >
                        <span className="inline-flex rounded-full bg-studio-emerald/15 px-2 py-0.5 text-[10px] font-bold uppercase text-studio-emerald">
                          #1 Top Video
                        </span>
                        <p className="text-xs font-bold text-studio-ink line-clamp-2">
                          {stats.topPerformer.title}
                        </p>
                        <p className="font-mono text-xs text-studio-emerald">
                          {stats.topPerformer.views.toLocaleString()} views &bull;{" "}
                          {stats.topPerformer.ratingCount.toLocaleString()} likes/ratings
                        </p>
                      </Link>
                    )}

                    {stats.lowestPerformer && (
                      <Link
                        href={`/videos/${stats.lowestPerformer.videoId}`}
                        className="rounded-xl border border-studio-amber/40 bg-studio-amber/5 p-3.5 space-y-2 hover:border-studio-amber transition"
                      >
                        <span className="inline-flex rounded-full bg-studio-amber/15 px-2 py-0.5 text-[10px] font-bold uppercase text-studio-amber">
                          Highest Packaging Upside
                        </span>
                        <p className="text-xs font-bold text-studio-ink line-clamp-2">
                          {stats.lowestPerformer.title}
                        </p>
                        <p className="font-mono text-xs text-studio-amber">
                          {stats.lowestPerformer.views.toLocaleString()} views &bull;{" "}
                          {stats.lowestPerformer.titleLength}ch title
                        </p>
                      </Link>
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* Areas of Improvement — How to Improve Content Reach */}
            {videos.length > 0 && (
              <section className="rounded-2xl border border-studio-amber/40 bg-studio-surface p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-studio-ink inline-flex items-center gap-2">
                      <Target className="h-4 w-4 text-studio-amber" />
                      Areas of Improvement &mdash; How to Improve Content Reach
                    </h2>
                    <p className="text-xs text-studio-muted">
                      Specific content packaging fixes, Shorts reach bridges, and CTR/search improvements across your videos.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={runningReachPlan}
                    onClick={handleGenerateReachPlan}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-3.5 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                  >
                    {runningReachPlan ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Generating Reach Plan...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{auditRun?.channelAudit ? "Refresh AI Reach Plan" : "Generate AI Reach Plan"}</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {contentReachImprovements.map((item, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl border p-4 space-y-2 ${
                        item.status === "high"
                          ? "border-studio-rose/40 bg-studio-rose/5"
                          : item.status === "medium"
                          ? "border-studio-amber/40 bg-studio-amber/5"
                          : "border-studio-emerald/40 bg-studio-emerald/5"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-studio-ink inline-flex items-center gap-1.5">
                          {item.status === "good" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-studio-emerald" />
                          ) : (
                            <AlertTriangle
                              className={`h-3.5 w-3.5 ${
                                item.status === "high" ? "text-studio-rose" : "text-studio-amber"
                              }`}
                            />
                          )}
                          {item.title}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            item.status === "high"
                              ? "bg-studio-rose/15 text-studio-rose"
                              : item.status === "medium"
                              ? "bg-studio-amber/15 text-studio-amber"
                              : "bg-studio-emerald/15 text-studio-emerald"
                          }`}
                        >
                          {item.status === "good" ? "Strong" : `${item.status} impact`}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-studio-muted">{item.metric}</p>
                      <p className="text-xs text-studio-ink/90 leading-relaxed">
                        <strong>How to improve reach:</strong> {item.howToImproveReach}
                      </p>
                      {item.targetVideoId && item.ctaLabel && (
                        <Link
                          href={`/videos/${item.targetVideoId}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-studio-accent hover:underline pt-1"
                        >
                          {item.ctaLabel}
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  ))}
                </div>

                {auditRun?.channelAudit?.growthPlaybook?.increaseViewsIdeas && (
                  <div className="rounded-xl border border-studio-pulse/35 bg-studio-bg p-4 space-y-2">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-pulse">
                      <TrendingUp className="h-3.5 w-3.5" />
                      AI Playbook: How to Increase Video Reach &amp; Views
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

            {/* Content Format Controls + Split Sections: Long Videos & Short Videos */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-studio-border bg-studio-bg p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setSectionView("both")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    sectionView === "both"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  All Content ({videos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSectionView("long")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    sectionView === "long"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  Long Videos ({rawLongVideos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSectionView("short")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    sectionView === "short"
                      ? "bg-studio-rose text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  Short Videos ({rawShortVideos.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-studio-muted" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter titles..."
                    className="rounded-xl border border-studio-border bg-studio-bg pl-8 pr-3 py-1.5 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                  />
                </div>

                <select
                  value={filterMode}
                  onChange={(e) => setFilterMode(e.target.value as FilterMode)}
                  className="rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-ink focus:outline-none"
                >
                  <option value="all">All Performance</option>
                  <option value="needs_improvement">Needs Optimization</option>
                  <option value="outperforming">Outperforming Avg</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-ink focus:outline-none"
                >
                  <option value="newest">Newest First</option>
                  <option value="most_viewed">Most Viewed</option>
                  <option value="least_viewed">Lowest Viewed</option>
                  <option value="most_engaged">Most Ratings</option>
                  <option value="highest_rate">Highest Engagement %</option>
                </select>
              </div>
            </div>

            {/* Section 1: Long Videos */}
            {(sectionView === "both" || sectionView === "long") && (
              <ContentFormatSection
                title="Long Videos"
                subtitle="Standard horizontal episodes (search, browse, watch-time & chapters)"
                badgeLabel="LONG-FORM"
                accentTone="accent"
                rawVideos={rawLongVideos}
                filteredVideos={longVideos}
                channelAvgViews={avgViews}
                emptyMessage="No long-form videos matched your current filter."
              />
            )}

            {/* Section 2: Short Videos */}
            {(sectionView === "both" || sectionView === "short") && (
              <ContentFormatSection
                title="Short Videos"
                subtitle="Vertical Shorts (<60s clips for fast non-subscriber discovery & channel reach)"
                badgeLabel="SHORTS"
                accentTone="rose"
                rawVideos={rawShortVideos}
                filteredVideos={shortVideos}
                channelAvgViews={avgViews}
                emptyMessage={
                  rawShortVideos.length === 0
                    ? "No Shorts detected in your recent catalog yet. Open any Long Video to extract high-retention Shorts hooks & timestamps."
                    : "No short videos matched your current filter."
                }
              />
            )}
          </>
        )}
      </main>
    </StudioShell>
  );
}

function ContentFormatSection({
  title,
  subtitle,
  badgeLabel,
  accentTone,
  rawVideos,
  filteredVideos,
  channelAvgViews,
  emptyMessage,
}: {
  title: string;
  subtitle: string;
  badgeLabel: string;
  accentTone: "accent" | "rose";
  rawVideos: ChannelVideoDto[];
  filteredVideos: ChannelVideoDto[];
  channelAvgViews: number;
  emptyMessage: string;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  useEffect(() => {
    setPage(1);
  }, [filteredVideos.length]);

  const paged = paginateItems(filteredVideos, page, pageSize);

  const totalViews = rawVideos.reduce((acc, v) => acc + v.views, 0);
  const totalRatings = rawVideos.reduce((acc, v) => acc + v.ratingCount, 0);
  const sectionAvgViews = rawVideos.length > 0 ? Math.round(totalViews / rawVideos.length) : 0;
  const engPct = totalViews > 0 ? ((totalRatings / totalViews) * 100).toFixed(2) : "0.00";
  const crispTitles = rawVideos.filter((v) => v.titleLength <= 60).length;

  return (
    <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-studio-ink">{title}</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                accentTone === "rose"
                  ? "bg-studio-rose/15 text-studio-rose border border-studio-rose/35"
                  : "bg-studio-accent/15 text-studio-accent border border-studio-accent/35"
              }`}
            >
              {badgeLabel} &bull; {rawVideos.length}
            </span>
          </div>
          <p className="text-xs text-studio-muted mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-ink">
            Total: <strong>{totalViews.toLocaleString()}</strong> views
          </span>
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-pulse">
            Avg: <strong>{sectionAvgViews.toLocaleString()}</strong>/video
          </span>
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-emerald">
            Engagement: <strong>{engPct}%</strong>
          </span>
          <span className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-studio-muted">
            Crisp Titles: <strong>{crispTitles}/{rawVideos.length}</strong>
          </span>
        </div>
      </div>

      {filteredVideos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-studio-border bg-studio-bg p-6 text-center text-xs text-studio-muted">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-2.5">
          {paged.items.map((video) => {
            const deltaPct = Math.round(((video.views - channelAvgViews) / Math.max(1, channelAvgViews)) * 100);
            const aboveAvg = video.views >= channelAvgViews;
            const engRate = video.views > 0 ? ((video.ratingCount / video.views) * 100).toFixed(2) : "0.00";

            return (
              <div
                key={video.videoId}
                className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-studio-border bg-studio-bg p-3.5 hover:border-studio-accent/50 transition"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {video.thumbnailUrl && (
                    <Link href={`/videos/${video.videoId}`} className="shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={video.thumbnailUrl}
                        alt={video.title}
                        className="h-16 w-28 rounded-lg border border-studio-border object-cover"
                      />
                    </Link>
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          video.shortVideo
                            ? "bg-studio-rose/15 text-studio-rose"
                            : "bg-studio-accent/15 text-studio-accent"
                        }`}
                      >
                        {video.shortVideo ? "SHORT" : "LONG VIDEO"}
                      </span>
                      <span className="font-mono text-[11px] text-studio-muted">
                        {video.publishedAt ? video.publishedAt.slice(0, 10) : "—"}
                      </span>
                      <span
                        className={`font-mono text-[10px] ${
                          video.titleLength <= 60 ? "text-studio-emerald" : "text-studio-amber"
                        }`}
                      >
                        {video.titleLength}ch title {video.titleLength > 60 ? "(mobile truncated)" : "(crisp)"}
                      </span>
                    </div>

                    <Link
                      href={`/videos/${video.videoId}`}
                      className="block text-sm font-semibold text-studio-ink line-clamp-1 hover:text-studio-accent"
                    >
                      {video.title}
                    </Link>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-studio-muted font-mono">
                      <span className="inline-flex items-center gap-1 text-studio-ink">
                        <Eye className="h-3.5 w-3.5 text-studio-pulse" />
                        {video.views.toLocaleString()} views
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] ${
                          aboveAvg
                            ? "bg-studio-emerald/15 text-studio-emerald"
                            : "bg-studio-amber/15 text-studio-amber"
                        }`}
                      >
                        {aboveAvg ? `+${deltaPct}%` : `${deltaPct}%`} vs avg
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ThumbsUp className="h-3 w-3 text-studio-accent" />
                        {video.ratingCount.toLocaleString()} ({engRate}%)
                      </span>
                    </div>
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
                  <Link
                    href={`/thumbnail-studio?videoId=${video.videoId}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-studio-pulse/40 bg-studio-pulse/10 px-2.5 py-1.5 text-xs font-medium text-studio-pulse hover:bg-studio-pulse/20"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    Thumbnails
                  </Link>
                  <Link
                    href={`/videos/${video.videoId}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-studio-accent px-3 py-1.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Video Details &amp; Optimize
                  </Link>
                </div>
              </div>
            );
          })}

          <PaginationBar
            page={paged.page}
            totalPages={paged.totalPages}
            totalItems={paged.totalItems}
            startIndex={paged.startIndex}
            endIndex={paged.endIndex}
            pageSize={paged.pageSize}
            pageSizeOptions={[6, 10, 20]}
            onPageChange={setPage}
            onPageSizeChange={(next) => {
              setPageSize(next);
              setPage(1);
            }}
          />
        </div>
      )}
    </section>
  );
}

function VideoKpi({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-studio-border bg-studio-surface p-3.5">
      <div className="flex items-center justify-between text-[11px] text-studio-muted">
        <span>{label}</span>
        {icon}
      </div>
      <p className="mt-1.5 font-mono text-xl font-bold text-studio-ink">{value}</p>
      <p className="mt-0.5 text-[10px] text-studio-muted">{sub}</p>
    </div>
  );
}
