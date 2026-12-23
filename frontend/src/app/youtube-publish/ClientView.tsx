"use client";

import { useCallback, useEffect, useState } from "react";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingState } from "@/components/LoadingState";
import { YoutubePublishBetaPanel } from "@/components/YoutubePublishBetaPanel";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";
import { PublishingKitDto } from "@/types/api";

export default function YoutubePublishBetaPage() {
  const { user, channel, snapshot, runs, aiStatus, loading, error: workspaceError } =
    useStudioWorkspace();

  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [initialVideoId, setInitialVideoId] = useState<string | null>(null);
  const [initialPlatform, setInitialPlatform] = useState<"youtube" | "instagram">("youtube");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("connected") === "1") {
      setOauthNotice("YouTube OAuth connected successfully. You can now load live video snippets and publish updates (Beta).");
    }
    const errParam = params.get("oauthError");
    if (errParam) {
      setOauthError(errParam.replace(/[\u0000-\u001F\u007F<>]/g, "").slice(0, 220));
    }
    const igOauth = params.get("ig_oauth");
    if (igOauth === "connected") {
      setOauthNotice("Instagram Reels connected successfully via Meta Business Login! You can now publish 9:16 Reels directly from Shorts Queue.");
      setInitialPlatform("instagram");
    } else if (igOauth === "error") {
      const safeIgMsg = (params.get("ig_message") || "")
        .replace(/[\u0000-\u001F\u007F<>]/g, "")
        .slice(0, 220);
      setOauthError(safeIgMsg || "Instagram OAuth failed. Check Meta App ID, Secret, and Redirect URI.");
      setInitialPlatform("instagram");
    } else if (window.location.hash === "#instagram-reels") {
      setInitialPlatform("instagram");
    }
    const vid = params.get("videoId");
    if (vid) {
      setInitialVideoId(vid);
    }
  }, []);

  const effectiveOauthError = oauthError ?? workspaceError;

  const findSuggestedKitForVideo = useCallback(
    (videoId: string): PublishingKitDto | null => {
      const match = runs.find(
        (r) => r.publishingKit != null && r.inputPayload && r.inputPayload.includes(videoId)
      );
      return match?.publishingKit ?? null;
    },
    [runs]
  );

  const availableVideos = snapshot?.videos ?? [];
  const initialVideo = initialVideoId
    ? availableVideos.find((v) => v.videoId === initialVideoId) ?? null
    : availableVideos[0] ?? null;

  if (loading) {
    return <StudioLoadingState />;
  }

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Direct Publish (YouTube & Instagram)"
      pageSubtitle={channel ? `Channel: ${channel.title}` : "YouTube Data API v3 & Meta Instagram OAuth"}
      backHref="/dashboard"
      backLabel="Channel Studio"
      headerActions={
        <span className="rounded-full bg-studio-amber/20 border border-studio-amber/40 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-studio-amber">
          BETA
        </span>
      }
    >
      <main className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 py-6">
        <YoutubePublishBetaPanel
          initialVideo={initialVideo}
          availableVideos={availableVideos}
          findSuggestedKitForVideo={findSuggestedKitForVideo}
          oauthNotice={oauthNotice}
          oauthError={effectiveOauthError}
          initialPlatform={initialPlatform}
        />
      </main>
    </StudioShell>
  );
}
