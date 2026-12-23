"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Tab, TabList, TabPanel, Tabs } from "react-tabs";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  History,
  Instagram,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
  Tv,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { HydrationSafeDateTime } from "@/components/HydrationSafeDateTime";
import { useAutoRefreshRequest } from "@/hooks/useAutoRefreshRequest";
import { api } from "@/lib/api";
import { safeOauthAuthorizeUrl } from "@/lib/safeUrl";
import {
  ChannelVideoDto,
  InstagramConnectionStatusResponse,
  InstagramOverviewResponse,
  LiveYoutubeVideoResponse,
  PublishingKitDto,
  UpdateYoutubeVideoResponse,
  VideoRevisionResponse,
  YoutubeConnectionStatusResponse,
} from "@/types/api";

interface YoutubePublishBetaPanelProps {
  initialVideo?: ChannelVideoDto | null;
  availableVideos?: ChannelVideoDto[];
  suggestedKit?: PublishingKitDto | null;
  findSuggestedKitForVideo?: (videoId: string) => PublishingKitDto | null;
  oauthNotice?: string | null;
  oauthError?: string | null;
  initialPlatform?: "youtube" | "instagram";
}

export function YoutubePublishBetaPanel({
  initialVideo = null,
  availableVideos = [],
  suggestedKit = null,
  findSuggestedKitForVideo,
  oauthNotice = null,
  oauthError = null,
  initialPlatform = "youtube",
}: YoutubePublishBetaPanelProps) {
  const [activeTabIndex, setActiveTabIndex] = useState<number>(
    initialPlatform === "instagram" ? 1 : 0
  );
  const [status, setStatus] = useState<YoutubeConnectionStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  // Custom OAuth Client ID + Secret (optional alternative to server env vars)
  const [showCredForm, setShowCredForm] = useState(false);
  const [showTokenForm, setShowTokenForm] = useState(false);
  const [pastedOauthToken, setPastedOauthToken] = useState("");
  const [connectingToken, setConnectingToken] = useState(false);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [savingCreds, setSavingCreds] = useState(false);
  const [connectingOauth, setConnectingOauth] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  // Instagram Reels Business OAuth
  const [igStatus, setIgStatus] = useState<InstagramConnectionStatusResponse | null>(null);
  const [igOverview, setIgOverview] = useState<InstagramOverviewResponse | null>(null);
  const [showIgCredForm, setShowIgCredForm] = useState(false);
  const [showIgTokenForm, setShowIgTokenForm] = useState(false);
  const [igAppId, setIgAppId] = useState("");
  const [igAppSecret, setIgAppSecret] = useState("");
  const [igConfigId, setIgConfigId] = useState("2255617182006059");
  const [igRedirectUri, setIgRedirectUri] = useState("");
  const [igToken, setIgToken] = useState("");
  const [igUserIdInput, setIgUserIdInput] = useState("");
  const [savingIgCreds, setSavingIgCreds] = useState(false);
  const [connectingIg, setConnectingIg] = useState(false);
  const [connectingIgToken, setConnectingIgToken] = useState(false);
  const [disconnectingIg, setDisconnectingIg] = useState(false);

  // Video selection & live editor
  const [videoIdInput, setVideoIdInput] = useState(initialVideo?.videoId ?? "");
  const [loadingLive, setLoadingLive] = useState(false);
  const [liveVideo, setLiveVideo] = useState<LiveYoutubeVideoResponse | null>(null);

  const [title, setTitle] = useState(initialVideo?.title ?? "");
  const [description, setDescription] = useState(initialVideo?.descriptionSnippet ?? "");
  const [tagsCsv, setTagsCsv] = useState("");
  const [categoryId, setCategoryId] = useState("20");
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [publishedResult, setPublishedResult] = useState<UpdateYoutubeVideoResponse | null>(null);
  const [revisions, setRevisions] = useState<VideoRevisionResponse[]>([]);
  const [refreshingRevId, setRefreshingRevId] = useState<string | null>(null);
  const [rollingBackRevId, setRollingBackRevId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(oauthError);
  const [bannerNotice, setBannerNotice] = useState<string | null>(oauthNotice);

  useEffect(() => {
    if (oauthError) setError(oauthError);
  }, [oauthError]);

  useEffect(() => {
    if (oauthNotice) setBannerNotice(oauthNotice);
  }, [oauthNotice]);

  useEffect(() => {
    if (initialPlatform === "instagram") {
      setActiveTabIndex(1);
      return;
    }
    if (typeof window !== "undefined") {
      if (
        window.location.hash === "#instagram-reels" ||
        window.location.search.includes("ig_oauth=")
      ) {
        setActiveTabIndex(1);
      }
    }
  }, [initialPlatform]);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setLoadingStatus(true);
    try {
      const [s, revList, instagram, instagramOverviewRes] = await Promise.all([
        api.getYoutubePublishStatus(),
        api.listYoutubeRevisions().catch(() => []),
        api.getInstagramStatus().catch(() => null),
        api.getInstagramOverview().catch(() => null),
      ]);
      setStatus(s);
      setRevisions(revList);
      if (instagramOverviewRes) {
        setIgOverview(instagramOverviewRes);
      }
      if (instagram) {
        const overviewHandle =
          instagramOverviewRes?.username &&
          instagramOverviewRes.username !== "instagram_creator"
            ? instagramOverviewRes.username
            : null;
        const resolvedUsername =
          overviewHandle ??
          (instagram.connectedUsername && instagram.connectedUsername !== "instagram_creator"
            ? instagram.connectedUsername
            : instagram.connectedUsername);
        setIgStatus({ ...instagram, connectedUsername: resolvedUsername });
        if (instagram.configId) {
          setIgConfigId(instagram.configId);
        }
        if (
          instagram.redirectUri &&
          instagram.redirectUri.startsWith("https://") &&
          !instagram.redirectUri.includes("localhost")
        ) {
          setIgRedirectUri(instagram.redirectUri);
        }
        if (!instagram.oauthConfigured && !instagram.connected) {
          setShowIgCredForm(true);
        }
      }
      if (!s.oauthConfigured) {
        setShowCredForm(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load YouTube Direct Publish status");
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useAutoRefreshRequest((source) => {
    return loadStatus(source === "automatic");
  });

  useEffect(() => {
    if (initialVideo?.videoId) {
      setVideoIdInput(initialVideo.videoId);
      setTitle(initialVideo.title);
      setDescription(initialVideo.descriptionSnippet || "");
    }
  }, [initialVideo]);

  const activeVideoId = useMemo(() => extractVideoId(videoIdInput), [videoIdInput]);

  const activeKit = useMemo(() => {
    if (suggestedKit) return suggestedKit;
    if (activeVideoId && findSuggestedKitForVideo) {
      return findSuggestedKitForVideo(activeVideoId);
    }
    return null;
  }, [suggestedKit, activeVideoId, findSuggestedKitForVideo]);

  const activeVideoMeta = useMemo(() => {
    if (initialVideo && initialVideo.videoId === activeVideoId) return initialVideo;
    return availableVideos.find((v) => v.videoId === activeVideoId) ?? initialVideo ?? null;
  }, [initialVideo, availableVideos, activeVideoId]);

  const formatYoutubeDescriptionFromKit = (kit: PublishingKitDto): string => {
    const isShort = Boolean(activeVideoMeta?.shortVideo);
    const chapters = isShort
      ? ""
      : (kit.chapters ?? []).map((c) => `${c.timestamp} ${c.title}`).join("\n");
    const hashtags = (kit.tags ?? [])
      .slice(0, 6)
      .map((t) => `#${t.replace(/\s+/g, "")}`)
      .join(" ");
    return [
      kit.seoDescription ?? "",
      chapters ? `\nChapters:\n${chapters}` : "",
      hashtags ? `\n${hashtags}` : "",
    ]
      .filter(Boolean)
      .join("\n")
      .trim();
  };

  const applyAiKit = (kit: PublishingKitDto, titleIndex = 0) => {
    const pickedTitle = kit.seoTitles?.[titleIndex]?.title ?? kit.seoTitles?.[0]?.title;
    if (pickedTitle) {
      setTitle(pickedTitle.slice(0, 100));
    }
    setDescription(formatYoutubeDescriptionFromKit(kit).slice(0, 5000));
    if (kit.tags && kit.tags.length > 0) {
      setTagsCsv(kit.tags.join(", "));
    }
    setPublishedResult(null);
    setBannerNotice("Loaded AI suggestions into the Beta editor below. Review carefully before pushing live.");
  };

  const handleSaveCredentials = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBannerNotice(null);
    setSavingCreds(true);
    try {
      const updated = await api.saveYoutubeOauthCredentials({
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim(),
      });
      setStatus(updated);
      setClientSecret("");
      setShowCredForm(false);
      setBannerNotice("Encrypted Google OAuth credentials saved. Now click Connect YouTube Account.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save OAuth credentials");
    } finally {
      setSavingCreds(false);
    }
  };

  const handleConnectYoutube = async () => {
    setError(null);
    setConnectingOauth(true);
    try {
      const res = await api.getYoutubeOauthAuthorizeUrl();
      const safeUrl = safeOauthAuthorizeUrl(res.authorizeUrl);
      if (!safeUrl) {
        throw new Error("Blocked unexpected YouTube OAuth redirect host.");
      }
      window.location.href = safeUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start YouTube OAuth flow");
      setConnectingOauth(false);
    }
  };

  const handleConnectWithToken = async (e: FormEvent) => {
    e.preventDefault();
    if (!pastedOauthToken.trim()) {
      setError("Paste a Google OAuth access token (ya29...) or refresh token (1//...).");
      return;
    }
    setError(null);
    setBannerNotice(null);
    setConnectingToken(true);
    try {
      const updated = await api.connectYoutubeOauthToken({
        oauthToken: pastedOauthToken.trim(),
        clientId: clientId.trim() || undefined,
        clientSecret: clientSecret.trim() || undefined,
      });
      setStatus(updated);
      setPastedOauthToken("");
      setShowTokenForm(false);
      setBannerNotice("Connected YouTube via Google OAuth token. Direct posting & live editing are now ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect with Google OAuth token");
    } finally {
      setConnectingToken(false);
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setDisconnecting(true);
    try {
      const updated = await api.disconnectYoutubeOauth();
      setStatus(updated);
      setLiveVideo(null);
      setPublishedResult(null);
      setBannerNotice("Disconnected YouTube OAuth tokens from your account.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disconnect YouTube OAuth");
    } finally {
      setDisconnecting(false);
    }
  };

  const handleSaveIgCredentials = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBannerNotice(null);
    setSavingIgCreds(true);
    try {
      const updated = await api.saveInstagramCredentials({
        appId: igAppId.trim(),
        appSecret: igAppSecret.trim(),
        configId: igConfigId.trim() || "2255617182006059",
        redirectUri: igRedirectUri.trim() || undefined,
      });
      setIgStatus(updated);
      setIgAppSecret("");
      setShowIgCredForm(false);
      setBannerNotice(
        `Saved encrypted Meta App credentials (${updated.appIdMasked ?? "configured"}) with Configuration ID ${updated.configId ?? "2255617182006059"}. Click Connect Instagram Reels (OAuth).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save Meta App credentials");
    } finally {
      setSavingIgCreds(false);
    }
  };

  const handleConnectInstagramOauth = async () => {
    setError(null);
    setConnectingIg(true);
    try {
      const res = await api.getInstagramAuthorizeUrl();
      const safeUrl = safeOauthAuthorizeUrl(res.authorizeUrl);
      if (!safeUrl) {
        throw new Error("Blocked unexpected Instagram OAuth redirect host.");
      }
      window.location.href = safeUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start Instagram OAuth flow");
      setConnectingIg(false);
    }
  };

  const handleConnectInstagramWithToken = async (e: FormEvent) => {
    e.preventDefault();
    if (!igToken.trim()) {
      setError("Paste a Meta / Instagram Graph access token.");
      return;
    }
    setError(null);
    setBannerNotice(null);
    setConnectingIgToken(true);
    try {
      const updated = await api.connectInstagramWithToken({
        accessToken: igToken.trim(),
        igUserId: igUserIdInput.trim() || undefined,
      });
      const overviewRes = await api.getInstagramOverview().catch(() => null);
      if (overviewRes) {
        setIgOverview(overviewRes);
      }
      const resolvedHandle =
        overviewRes?.username && overviewRes.username !== "instagram_creator"
          ? overviewRes.username
          : updated.connectedUsername;
      const syncedStatus = { ...updated, connectedUsername: resolvedHandle };
      setIgStatus(syncedStatus);
      setIgToken("");
      setShowIgTokenForm(false);
      setBannerNotice(
        `Connected Instagram Reels${resolvedHandle ? ` (@${resolvedHandle.replace(/^@/, "")})` : ""}! You can now upload 9:16 Reels directly from Shorts Queue.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to connect Instagram Graph token");
    } finally {
      setConnectingIgToken(false);
    }
  };

  const handleDisconnectInstagram = async () => {
    setError(null);
    setDisconnectingIg(true);
    try {
      const updated = await api.disconnectInstagram();
      setIgStatus(updated);
      setBannerNotice("Disconnected Instagram Reels account.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disconnect Instagram account");
    } finally {
      setDisconnectingIg(false);
    }
  };

  const handleLoadLiveSnippet = async () => {
    if (!activeVideoId) {
      setError("Select a video or enter a valid 11-character YouTube video ID / URL first.");
      return;
    }
    setError(null);
    setBannerNotice(null);
    setLoadingLive(true);
    try {
      const live = await api.getLiveYoutubeVideo(activeVideoId);
      setLiveVideo(live);
      setTitle(live.title || "");
      setDescription(live.description || "");
      setTagsCsv((live.tags ?? []).join(", "));
      setCategoryId(live.categoryId || "20");
      setPublishedResult(null);
      setBannerNotice(`Loaded live metadata (${live.privacyStatus}) from YouTube Data API v3.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load live video snippet");
    } finally {
      setLoadingLive(false);
    }
  };

  const handlePublishUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeVideoId) {
      setError("Enter or select a valid YouTube Video ID.");
      return;
    }
    if (!confirmOverwrite) {
      setError("Check the Beta confirmation box before pushing changes live to YouTube.");
      return;
    }

    setError(null);
    setBannerNotice(null);
    setPublishing(true);
    try {
      const parsedTags = tagsCsv
        .split(",")
        .map((t) => t.trim())
        .filter((t) => t.length > 0);

      const res = await api.updateYoutubeVideo(activeVideoId, {
        title: title.trim(),
        description: description.trim(),
        tags: parsedTags,
        categoryId: categoryId.trim() || undefined,
      });
      setPublishedResult(res);
      setConfirmOverwrite(false);
      setBannerNotice(`Live YouTube video ${res.videoId} updated successfully (revision saved for 1-click rollback).`);
      setRevisions(await api.listYoutubeRevisions().catch(() => []));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish update to YouTube");
    } finally {
      setPublishing(false);
    }
  };

  const handleRefreshImpact = async (revId: string) => {
    setError(null);
    setRefreshingRevId(revId);
    try {
      const updated = await api.refreshYoutubeRevisionImpact(revId);
      setRevisions((prev) => prev.map((r) => (r.id === revId ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh live YouTube metrics");
    } finally {
      setRefreshingRevId(null);
    }
  };

  const handleRollback = async (rev: VideoRevisionResponse) => {
    setError(null);
    setBannerNotice(null);
    setRollingBackRevId(rev.id);
    try {
      const res = await api.rollbackYoutubeRevision(rev.videoId, rev.id);
      setPublishedResult(res);
      setTitle(res.title);
      setDescription(res.description);
      setTagsCsv((res.tags ?? []).join(", "));
      setBannerNotice(`Rolled back video ${rev.videoId} to "${res.title}".`);
      setRevisions(await api.listYoutubeRevisions().catch(() => []));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rollback failed");
    } finally {
      setRollingBackRevId(null);
    }
  };

  const parsedTagsPreview = tagsCsv
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const tagCharCount = parsedTagsPreview.join(",").length;

  return (
    <div className="space-y-6">
      {/* Explicit BETA Banner */}
      <div className="rounded-2xl border border-studio-amber/40 bg-studio-amber/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-studio-amber/20 border border-studio-amber/40">
            <FlaskConical className="h-4 w-4 text-studio-amber" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-studio-ink">Direct YouTube Publish</h2>
              <span className="rounded-full bg-studio-amber/20 border border-studio-amber/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-studio-amber">
                BETA &bull; ISOLATED TAB
              </span>
            </div>
            <p className="text-xs text-studio-muted leading-relaxed">
              Experimental YouTube Data API v3 (<code className="font-mono">videos.update</code>) integration.
              Changes submitted here overwrite your live video&apos;s title, description, chapters, and tags on YouTube.
              Your Copy Studio workflow remains untouched in the main studio tabs.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
          {error}
        </div>
      )}

      {bannerNotice && (
        <div className="rounded-xl border border-studio-emerald/40 bg-studio-emerald/10 px-4 py-3 text-xs text-studio-emerald">
          {bannerNotice}
        </div>
      )}

      <Tabs
        selectedIndex={activeTabIndex}
        onSelect={(index) => setActiveTabIndex(index)}
      >
        <TabList className="flex flex-wrap items-center gap-2 rounded-2xl border border-studio-border bg-studio-surface p-1.5 mb-6">
          <Tab
            className="inline-flex items-center gap-2 rounded-xl border border-transparent px-4 py-2 text-xs font-semibold text-studio-muted hover:text-studio-ink cursor-pointer outline-none transition"
            selectedClassName="!border-studio-amber/40 !bg-studio-amber/15 !text-studio-amber"
          >
            <Tv className="h-4 w-4" />
            <span>YouTube</span>
            {status?.connected && (
              <span className="h-2 w-2 rounded-full bg-studio-emerald" title="Connected" />
            )}
          </Tab>
          <Tab
            className="inline-flex items-center gap-2 rounded-xl border border-transparent px-4 py-2 text-xs font-semibold text-studio-muted hover:text-studio-ink cursor-pointer outline-none transition"
            selectedClassName="!border-fuchsia-500/40 !bg-fuchsia-500/15 !text-fuchsia-300"
          >
            <Instagram className="h-4 w-4" />
            <span>Instagram</span>
            {igStatus?.connected && (
              <span className="h-2 w-2 rounded-full bg-studio-emerald" title="Connected" />
            )}
          </Tab>
        </TabList>

        <TabPanel className="hidden" selectedClassName="!block space-y-6">
      {/* OAuth Connection Panel */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-studio-ink flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-studio-amber" />
              Step 1 &mdash; YouTube Write OAuth Connection (youtube.force-ssl)
            </h3>
            <p className="text-xs text-studio-muted">
              An API key alone can only read public pages. Direct editing requires an OAuth 2.0 token (AES-256-GCM encrypted at rest).
            </p>
          </div>

          {loadingStatus ? (
            <Loader2 className="h-4 w-4 animate-spin text-studio-accent" />
          ) : status?.connected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-emerald/40 bg-studio-emerald/15 px-3 py-1 text-xs font-semibold text-studio-emerald">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Connected: {status.connectedChannelTitle || "YouTube Channel"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-border bg-studio-bg px-3 py-1 text-xs font-medium text-studio-muted">
              Not Connected
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!status?.oauthConfigured || connectingOauth}
            onClick={handleConnectYoutube}
            className="inline-flex items-center gap-2 rounded-xl bg-studio-amber px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
          >
            {connectingOauth ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            <span>{status?.connected ? "Reconnect YouTube Account" : "Connect YouTube Account (OAuth)"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTokenForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-medium text-studio-ink hover:border-studio-accent"
          >
            <KeyRound className="h-3.5 w-3.5 text-studio-amber" />
            <span>{showTokenForm ? "Hide Token Paste" : "Paste Google OAuth Token"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCredForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-medium text-studio-ink hover:border-studio-accent"
          >
            {showCredForm ? "Hide OAuth Client Setup" : "Configure Google OAuth Client ID/Secret"}
          </button>

          {status?.connected && (
            <button
              type="button"
              disabled={disconnecting}
              onClick={handleDisconnect}
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-rose/35 bg-studio-rose/10 px-3 py-2 text-xs font-medium text-studio-rose hover:bg-studio-rose/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Disconnect
            </button>
          )}
        </div>

        {showCredForm && (
          <div className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-4">
            <div className="space-y-1.5 text-xs text-studio-muted">
              <p className="font-semibold text-studio-ink">Google Cloud Console Setup (Testing Mode = Instant Personal Use):</p>
              <ol className="list-decimal pl-4 space-y-1">
                <li>Enable <strong className="text-studio-ink">YouTube Data API v3</strong> in Google Cloud Console.</li>
                <li>Configure OAuth Consent Screen (<strong className="text-studio-ink">Testing</strong> mode) and add your Gmail/YouTube account under <strong className="text-studio-ink">Test users</strong>.</li>
                <li>Create an <strong className="text-studio-ink">OAuth Client ID (Web application)</strong> with this Authorized Redirect URI:</li>
              </ol>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <code className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 font-mono text-[11px] text-studio-ink">
                  {status?.redirectUri || "http://localhost:8080/api/youtube/oauth/callback"}
                </code>
                <CopyButton
                  text={status?.redirectUri || "http://localhost:8080/api/youtube/oauth/callback"}
                  label="Copy URI"
                />
              </div>
              {status?.hasCustomClientCredentials && status.customClientIdMasked && (
                <p className="text-[11px] text-studio-emerald pt-1">
                  Saved encrypted Client ID: <code className="font-mono">{status.customClientIdMasked}</code>
                </p>
              )}
            </div>

            <form onSubmit={handleSaveCredentials} className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                  Google OAuth Client ID
                </label>
                <input
                  type="text"
                  required
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="123456789-xxxx.apps.googleusercontent.com"
                  className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                  Google OAuth Client Secret
                </label>
                <input
                  type="password"
                  required
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="GOCSPX-..."
                  className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingCreds}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                >
                  {savingCreds && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Encrypted OAuth Credentials
                </button>
              </div>
            </form>
          </div>
        )}

        {showTokenForm && (
          <form onSubmit={handleConnectWithToken} className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-3">
            <div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                Google OAuth Access Token (ya29...) or Refresh Token (1//...)
              </label>
              <textarea
                rows={2}
                required
                value={pastedOauthToken}
                onChange={(e) => setPastedOauthToken(e.target.value)}
                placeholder="ya29.a0... or 1//0g..."
                className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs font-mono text-studio-ink focus:border-studio-accent focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-studio-muted">
                Requires YouTube Data API v3 write scope (<code className="font-mono">youtube.force-ssl</code>). Tokens are encrypted with AES-256-GCM at rest.
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={connectingToken}
                className="inline-flex items-center gap-1.5 rounded-xl bg-studio-amber px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
              >
                {connectingToken && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Connect Using Token
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Video Metadata Push Form */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-studio-ink">
              Step 2 &mdash; Select Video &amp; Review Live Metadata Update (Beta)
            </h3>
            <p className="text-xs text-studio-muted">
              Pull live snippet values from YouTube or pre-fill from your generated AI SEO kit before updating.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status?.connected && activeVideoId && (
              <button
                type="button"
                disabled={loadingLive}
                onClick={handleLoadLiveSnippet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-pulse disabled:opacity-50"
              >
                {loadingLive ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 text-studio-pulse" />
                )}
                Load Live Snippet from YouTube
              </button>
            )}

            {activeKit && (
              <button
                type="button"
                onClick={() => applyAiKit(activeKit, 0)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-accent/40 bg-studio-accent/15 px-3 py-1.5 text-xs font-semibold text-studio-accent hover:bg-studio-accent/25"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Fill from Latest AI Suggestions
              </button>
            )}
          </div>
        </div>

        {/* Target Video Selector */}
        {!initialVideo && (
          <div className="grid gap-3 sm:grid-cols-2">
            {availableVideos.length > 0 && (
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                  Pick Video from Connected Channel
                </label>
                <select
                  value={activeVideoId}
                  onChange={(e) => {
                    const pickedId = e.target.value;
                    setVideoIdInput(pickedId);
                    const vid = availableVideos.find((v) => v.videoId === pickedId);
                    if (vid) {
                      setTitle(vid.title);
                      setDescription(vid.descriptionSnippet || "");
                      setLiveVideo(null);
                      setPublishedResult(null);
                    }
                  }}
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                >
                  <option value="">-- Choose a channel video --</option>
                  {availableVideos.map((v) => (
                    <option key={v.videoId} value={v.videoId}>
                      {v.title} ({v.views.toLocaleString()} views)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                Or Enter YouTube Video ID / URL
              </label>
              <input
                type="text"
                value={videoIdInput}
                onChange={(e) => setVideoIdInput(e.target.value)}
                placeholder="LvK_GMColPE or https://www.youtube.com/watch?v=..."
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none font-mono"
              />
            </div>
          </div>
        )}

        {/* Quick AI Title Picker Pills when AI kit exists */}
        {activeKit && activeKit.seoTitles && activeKit.seoTitles.length > 0 && (
          <div className="rounded-xl border border-studio-border bg-studio-bg p-3 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
              Click an AI Title Candidate to Load All Suggested Fields:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {activeKit.seoTitles.map((t, idx) => (
                <button
                  key={`${idx}-${t.title}`}
                  type="button"
                  onClick={() => applyAiKit(activeKit, idx)}
                  className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 text-left text-[11px] text-studio-ink hover:border-studio-accent"
                >
                  <span className="font-mono font-bold text-studio-accent">#{idx + 1}</span>{" "}
                  <span className="line-clamp-1 inline">{t.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {liveVideo && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-studio-pulse/35 bg-studio-pulse/10 px-3.5 py-2 text-xs text-studio-ink">
            <span>
              Live YouTube Status: <strong className="uppercase">{liveVideo.privacyStatus}</strong>
            </span>
            <span>&bull;</span>
            <span>
              Category ID: <code className="font-mono">{liveVideo.categoryId}</code>
            </span>
          </div>
        )}

        <form onSubmit={handlePublishUpdate} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium uppercase tracking-wider text-studio-muted">
                Video Title *
              </label>
              <span
                className={`font-mono text-[11px] ${
                  title.length > 100 ? "text-studio-rose" : title.length > 60 ? "text-studio-amber" : "text-studio-emerald"
                }`}
              >
                {title.length}/100 chars
              </span>
            </div>
            <input
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Video title (max 100 characters)"
              className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink focus:border-studio-accent focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium uppercase tracking-wider text-studio-muted">
                Description + Validated Chapters
              </label>
              <span
                className={`font-mono text-[11px] ${
                  description.length > 5000 ? "text-studio-rose" : "text-studio-muted"
                }`}
              >
                {description.length}/5000 chars
              </span>
            </div>
            <textarea
              rows={8}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Paste or pre-fill YouTube description & chapters..."
              className="w-full rounded-xl border border-studio-border bg-studio-bg p-3.5 text-xs leading-relaxed text-studio-ink focus:border-studio-accent focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium uppercase tracking-wider text-studio-muted">
                  SEO Tags (Comma-Separated)
                </label>
                <span
                  className={`font-mono text-[11px] ${
                    tagCharCount > 470 ? "text-studio-amber" : "text-studio-muted"
                  }`}
                >
                  {parsedTagsPreview.length} tags &bull; {tagCharCount}/470 chars
                </span>
              </div>
              <input
                type="text"
                value={tagsCsv}
                onChange={(e) => setTagsCsv(e.target.value)}
                placeholder="gaming, gameplay walkthrough, boss guide"
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                YouTube Category ID
              </label>
              <input
                type="text"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                placeholder="20 (Gaming)"
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-mono text-studio-ink focus:border-studio-accent focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-studio-amber/35 bg-studio-amber/5 p-3 text-xs text-studio-ink cursor-pointer">
            <input
              type="checkbox"
              checked={confirmOverwrite}
              onChange={(e) => setConfirmOverwrite(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-amber-500"
            />
            <span>
              <strong className="text-studio-amber inline-flex items-center gap-1">
                <ShieldAlert className="h-3.5 w-3.5" />
                Beta Confirmation:
              </strong>{" "}
              I understand this will directly overwrite the live title, description, and tags on YouTube video{" "}
              <code className="font-mono">{activeVideoId || "(select video)"}</code>.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="inline-flex items-center gap-1.5 text-[11px] text-studio-muted">
              <AlertTriangle className="h-3.5 w-3.5 text-studio-amber" />
              Requires connected YouTube OAuth account owning this video.
            </p>
            <button
              type="submit"
              disabled={!status?.connected || !activeVideoId || publishing || !confirmOverwrite}
              className="inline-flex items-center gap-2 rounded-xl bg-studio-amber px-5 py-2.5 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
            >
              {publishing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Updating Live Video...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Publish Update to YouTube (Beta)</span>
                </>
              )}
            </button>
          </div>
        </form>

        {publishedResult && (
          <div className="rounded-xl border border-studio-emerald/40 bg-studio-emerald/10 p-4 space-y-2">
            <p className="text-xs font-semibold text-studio-emerald flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              Published live to YouTube at <HydrationSafeDateTime value={publishedResult.updatedAt} display="time" />
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={publishedResult.watchUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-surface px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View Live Video
              </a>
              <a
                href={publishedResult.youtubeStudioUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-surface px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Verify in YouTube Studio
              </a>
            </div>
          </div>
        )}
      </section>

      {/* Publish History, 1-Click Rollback & Before/After Experiment Tracker */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-studio-ink inline-flex items-center gap-2">
              <History className="h-4 w-4 text-studio-pulse" />
              Experiment Change Log &amp; 1-Click Rollback ({revisions.length})
            </h3>
            <p className="text-xs text-studio-muted">
              Tracks pre-update snapshots, measures Views &amp; Likes gained since publishing, and allows instant metadata rollback.
            </p>
          </div>
        </div>

        {revisions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-studio-border bg-studio-bg p-4 text-xs text-studio-muted text-center">
            No live updates pushed yet. Every metadata or thumbnail update published here saves a rollback point and baseline metrics.
          </p>
        ) : (
          <div className="space-y-2.5">
            {revisions.map((rev) => (
              <div
                key={rev.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-studio-border bg-studio-bg p-3.5 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-studio-amber/15 border border-studio-amber/35 px-2 py-0.5 text-[10px] font-bold uppercase text-studio-amber">
                      {rev.actionType}
                    </span>
                    <span className="font-mono text-[11px] text-studio-muted break-all">
                      {rev.videoId} &bull; <HydrationSafeDateTime value={rev.createdAt} />
                    </span>
                  </div>
                  {rev.previousTitle && (
                    <p className="text-[11px] text-studio-muted line-through truncate">
                      Before: {rev.previousTitle}
                    </p>
                  )}
                  {rev.newTitle && (
                    <p className="font-semibold text-studio-ink truncate">
                      After: {rev.newTitle}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                    <span className="text-studio-muted">
                      Baseline: {rev.viewsBefore.toLocaleString()} views / {rev.likesBefore.toLocaleString()} likes
                    </span>
                    <span className="inline-flex items-center gap-1 text-studio-emerald font-semibold">
                      <TrendingUp className="h-3 w-3" />
                      {rev.viewsDelta >= 0 ? `+${rev.viewsDelta.toLocaleString()}` : rev.viewsDelta.toLocaleString()} views,{" "}
                      {rev.likesDelta >= 0 ? `+${rev.likesDelta.toLocaleString()}` : rev.likesDelta.toLocaleString()} likes
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!status?.connected || refreshingRevId === rev.id}
                    onClick={() => handleRefreshImpact(rev.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-pulse disabled:opacity-50"
                  >
                    {refreshingRevId === rev.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <TrendingUp className="h-3 w-3 text-studio-pulse" />
                    )}
                    Update Impact
                  </button>

                  {rev.rollbackAvailable && (
                    <button
                      type="button"
                      disabled={!status?.connected || rollingBackRevId === rev.id}
                      onClick={() => handleRollback(rev)}
                      className="inline-flex items-center gap-1 rounded-lg border border-studio-rose/35 bg-studio-rose/10 px-2.5 py-1.5 text-xs font-semibold text-studio-rose hover:bg-studio-rose/20 disabled:opacity-50"
                    >
                      {rollingBackRevId === rev.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3 w-3" />
                      )}
                      Rollback
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
        </TabPanel>

        <TabPanel className="hidden" selectedClassName="!block space-y-6">
          {/* Instagram Reels OAuth Connection Panel */}
          <section
            id="instagram-reels"
            className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-studio-ink flex items-center gap-2">
                  <Instagram className="h-4 w-4 text-fuchsia-400" />
                  Instagram Reels Publishing Connection (Meta Login for Business)
                </h3>
                <p className="text-xs text-studio-muted">
                  Connect your Instagram Professional account using Configuration ID{" "}
                  <code className="font-mono text-studio-ink">{igStatus?.configId || igConfigId}</code> to publish 9:16 Reels directly from Shorts Queue (AES-256-GCM encrypted at rest).
                </p>
              </div>

              {loadingStatus ? (
                <Loader2 className="h-4 w-4 animate-spin text-fuchsia-400" />
              ) : igStatus?.connected ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-emerald/40 bg-studio-emerald/15 px-3 py-1 text-xs font-semibold text-studio-emerald">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Connected:{" "}
                  {(() => {
                    const candidate =
                      (igOverview?.username && igOverview.username !== "instagram_creator"
                        ? igOverview.username
                        : null) ||
                      (igStatus.connectedUsername &&
                      igStatus.connectedUsername !== "instagram_creator"
                        ? igStatus.connectedUsername
                        : null);
                    return candidate ? `@${candidate.replace(/^@/, "")}` : "Instagram Reels";
                  })()}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-border bg-studio-bg px-3 py-1 text-xs font-medium text-studio-muted">
                  Not Connected
                </span>
              )}
            </div>

            {igStatus?.connected && igStatus.igUserId && !/^\d+$/.test(igStatus.igUserId) && (
              <div className="rounded-xl border border-studio-amber/45 bg-studio-amber/10 px-3.5 py-2.5 text-xs text-studio-amber flex flex-wrap items-center justify-between gap-2">
                <span>
                  Saved IG Account ID <code className="font-mono font-bold">{igStatus.igUserId}</code> is a handle rather than a numeric Meta IG Business User ID (<code className="font-mono">1784...</code>). Meta Reels upload will reject handles — paste your token with your numeric IG User ID (or leave it blank for auto-discovery).
                </span>
                <button
                  type="button"
                  onClick={() => setShowIgTokenForm(true)}
                  className="rounded-lg border border-studio-amber/50 bg-studio-surface px-2.5 py-1 text-[11px] font-semibold text-studio-ink hover:border-fuchsia-400"
                >
                  Update IG User ID
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!igStatus?.oauthConfigured || connectingIg}
                onClick={handleConnectInstagramOauth}
                className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
              >
                {connectingIg ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Instagram className="h-3.5 w-3.5" />
                )}
                <span>{igStatus?.connected ? "Reconnect Instagram Reels (OAuth)" : "Connect Instagram Reels (OAuth)"}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowIgTokenForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-medium text-studio-ink hover:border-fuchsia-400"
              >
                <KeyRound className="h-3.5 w-3.5 text-fuchsia-400" />
                <span>{showIgTokenForm ? "Hide Graph Token Paste" : "Paste Meta Graph Token"}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowIgCredForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-medium text-studio-ink hover:border-fuchsia-400"
              >
                {showIgCredForm ? "Hide Meta App Setup" : "Configure Meta App ID/Secret"}
              </button>

              {igStatus?.connected && (
                <button
                  type="button"
                  disabled={disconnectingIg}
                  onClick={handleDisconnectInstagram}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-studio-rose/35 bg-studio-rose/10 px-3 py-2 text-xs font-medium text-studio-rose hover:bg-studio-rose/20 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              )}
            </div>

            {showIgCredForm && (
              <div className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-4">
                <div className="space-y-1.5 text-xs text-studio-muted">
                  <p className="font-semibold text-studio-ink">Meta Developer Console Setup (Facebook Login for Business):</p>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>Meta strictly rejects <code className="font-mono text-studio-ink">localhost</code> &amp; <code className="font-mono text-studio-ink">http://</code> for Valid OAuth Redirect URIs and requires a <strong className="text-studio-ink">public HTTPS URL</strong>.</li>
                    <li>For local dev, expose backend port <code className="font-mono text-studio-ink">8080</code> over HTTPS (for example <code className="font-mono text-studio-ink">ngrok http 8080</code> or <code className="font-mono text-studio-ink">cloudflared tunnel --url http://localhost:8080</code>) and enter <code className="font-mono text-studio-ink">https://&lt;your-domain&gt;/api/instagram/oauth/callback</code> below, OR skip Meta OAuth locally using <strong className="text-studio-ink">Paste Meta Graph Token</strong>.</li>
                    <li>Paste the exact same HTTPS URI into <strong className="text-studio-ink">Facebook Login for Business &rarr; Settings &rarr; Valid OAuth Redirect URIs</strong>:</li>
                  </ol>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <code className="rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 font-mono text-[11px] text-studio-ink">
                      {igRedirectUri.trim() || igStatus?.redirectUri || "https://your-domain.com/api/instagram/oauth/callback"}
                    </code>
                    <CopyButton
                      text={igRedirectUri.trim() || igStatus?.redirectUri || "https://your-domain.com/api/instagram/oauth/callback"}
                      label="Copy URI"
                    />
                  </div>
                  {igStatus?.appIdMasked && (
                    <p className="text-[11px] text-studio-emerald pt-1">
                      Saved encrypted Meta App ID: <code className="font-mono">{igStatus.appIdMasked}</code>
                    </p>
                  )}
                </div>

                <form onSubmit={handleSaveIgCredentials} className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                      Meta App ID
                    </label>
                    <input
                      type="text"
                      required
                      value={igAppId}
                      onChange={(e) => setIgAppId(e.target.value)}
                      placeholder="123456789012345"
                      className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink focus:border-fuchsia-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                      Meta App Secret
                    </label>
                    <input
                      type="password"
                      required
                      value={igAppSecret}
                      onChange={(e) => setIgAppSecret(e.target.value)}
                      placeholder="Meta App Secret"
                      className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink focus:border-fuchsia-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                      Configuration ID
                    </label>
                    <input
                      type="text"
                      required
                      value={igConfigId}
                      onChange={(e) => setIgConfigId(e.target.value)}
                      placeholder="2255617182006059"
                      className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 font-mono text-xs text-studio-ink focus:border-fuchsia-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                      Public HTTPS OAuth Redirect URI
                    </label>
                    <input
                      type="url"
                      value={igRedirectUri}
                      onChange={(e) => setIgRedirectUri(e.target.value)}
                      placeholder="https://your-domain.com/api/instagram/oauth/callback"
                      className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 font-mono text-xs text-studio-ink focus:border-fuchsia-400 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingIgCreds}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                    >
                      {savingIgCreds && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Save Encrypted Meta Credentials
                    </button>
                  </div>
                </form>
              </div>
            )}

            {showIgTokenForm && (
              <form onSubmit={handleConnectInstagramWithToken} className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                      Meta / Instagram Graph Access Token
                    </label>
                    <input
                      type="password"
                      required
                      value={igToken}
                      onChange={(e) => setIgToken(e.target.value)}
                      placeholder="EAAB..."
                      className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs font-mono text-studio-ink focus:border-fuchsia-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                      Optional Numeric IG Business User ID
                    </label>
                    <input
                      type="text"
                      value={igUserIdInput}
                      onChange={(e) => setIgUserIdInput(e.target.value)}
                      placeholder="178414... (digits only, NOT @username)"
                      className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs font-mono text-studio-ink focus:border-fuchsia-400 focus:outline-none"
                    />
                  </div>
                </div>
                {igUserIdInput.trim() && !/^\d+$/.test(igUserIdInput.trim()) && (
                  <p className="rounded-lg border border-studio-amber/40 bg-studio-amber/10 px-3 py-1.5 text-[11px] text-studio-amber">
                    &ldquo;{igUserIdInput.trim()}&rdquo; looks like a handle/username, not a numeric ID. Meta requires digits (e.g. <code className="font-mono">178414...</code>). StudioPulse will try auto-resolving your numeric ID from the token, or leave this blank.
                  </p>
                )}
                <p className="text-[11px] text-studio-muted">
                  Leave blank for auto-discovery across Pages, Business Portfolio, or granular scopes; if needed, enter the numeric ID (not <code className="font-mono">@handle</code>) from Meta Graph API Explorer (<code className="font-mono">GET /me/accounts?fields=instagram_business_account{"{id,username}"}</code>).
                </p>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={connectingIgToken}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-4 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
                  >
                    {connectingIgToken && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Connect Using Token
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-studio-ink">
                  Step 2 &mdash; Instagram Reels Metrics &amp; Publishing
                </h3>
                <p className="text-xs text-studio-muted">
                  Once connected above, publish 9:16 cuts from Shorts Queue or cross-post existing YouTube Shorts from Content Analytics with engaging captions and YouTube URLs.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  href="/shorts-queue"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500"
                >
                  <Instagram className="h-3.5 w-3.5" />
                  Shorts Queue
                </Link>
                <Link
                  href="/video-analytics"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-500/45 bg-fuchsia-500/15 px-3.5 py-2 text-xs font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25"
                >
                  Content Analytics
                </Link>
              </div>
            </div>

            {igOverview?.connected && (
              <div className="space-y-3 border-t border-studio-border pt-4">
                {(igOverview.username || igOverview.profileName) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Instagram className="h-4 w-4 shrink-0 text-fuchsia-400" />
                      <span className="font-semibold text-studio-ink truncate">
                        {igOverview.username && igOverview.username !== "instagram_creator"
                          ? `@${igOverview.username.replace(/^@/, "")}`
                          : "Instagram Creator"}
                        {igOverview.profileName ? ` (${igOverview.profileName})` : ""}
                      </span>
                    </div>
                    {igOverview.username && igOverview.username !== "instagram_creator" && (
                      <a
                        href={`https://www.instagram.com/${igOverview.username.replace(/^@/, "")}/`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-fuchsia-300 hover:underline"
                      >
                        View Profile <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
                    <p className="text-[11px] text-studio-muted">Followers</p>
                    <p className="mt-0.5 font-mono font-bold text-studio-ink">
                      {igOverview.followersCount != null ? igOverview.followersCount.toLocaleString() : "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
                    <p className="text-[11px] text-studio-muted">Total Media</p>
                    <p className="mt-0.5 font-mono font-bold text-studio-ink">
                      {igOverview.mediaCount != null ? igOverview.mediaCount.toLocaleString() : "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
                    <p className="text-[11px] text-studio-muted">Recent Likes</p>
                    <p className="mt-0.5 font-mono font-bold text-fuchsia-300">
                      {igOverview.totalRecentLikes.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
                    <p className="text-[11px] text-studio-muted">Recent Comments</p>
                    <p className="mt-0.5 font-mono font-bold text-studio-pulse">
                      {igOverview.totalRecentComments.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
                    <p className="text-[11px] text-studio-muted">Recent Views</p>
                    <p className="mt-0.5 font-mono font-bold text-studio-emerald">
                      {igOverview.totalRecentPlays > 0 ||
                      igOverview.recentMedia.some((m) => m.playsCount != null)
                        ? igOverview.totalRecentPlays.toLocaleString()
                        : "—"}
                    </p>
                  </div>
                </div>

                {igOverview.note && (
                  <p className="rounded-xl border border-studio-amber/40 bg-studio-amber/10 px-3 py-2 text-[11px] text-studio-amber">
                    {igOverview.note}
                  </p>
                )}

                {igOverview.recentMedia.length > 0 && (
                  <div className="space-y-2">
                    {igOverview.recentMedia.slice(0, 5).map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-studio-ink truncate">
                            {item.caption?.split(/\r?\n/)[0]?.trim() || "Instagram Reel"}
                          </p>
                          <p className="text-[11px] font-mono text-studio-muted">
                            Likes: {(item.likeCount ?? 0).toLocaleString()} &bull; Comments:{" "}
                            {(item.commentsCount ?? 0).toLocaleString()}
                            {item.playsCount != null && ` • Views: ${item.playsCount.toLocaleString()}`}
                          </p>
                        </div>
                        {item.permalink && (
                          <a
                            href={item.permalink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-fuchsia-300 hover:underline"
                          >
                            View Reel <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </TabPanel>
      </Tabs>
    </div>
  );
}

function extractVideoId(raw: string): string {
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
