"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import { YoutubePublishBetaPanel } from "@/components/YoutubePublishBetaPanel";
import { api, getStoredToken } from "@/lib/api";
import {
  AiStatusResponse,
  ChannelSnapshotDto,
  GenerationRunResponse,
  ProjectResponse,
  PublishingKitDto,
  UserSummary,
} from "@/types/api";

export default function YoutubePublishBetaPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [channel, setChannel] = useState<ProjectResponse | null>(null);
  const [snapshot, setSnapshot] = useState<ChannelSnapshotDto | null>(null);
  const [runs, setRuns] = useState<GenerationRunResponse[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);

  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [initialVideoId, setInitialVideoId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("connected") === "1") {
      setOauthNotice("YouTube OAuth connected successfully. You can now load live video snippets and publish updates (Beta).");
    }
    const errParam = params.get("oauthError");
    if (errParam) {
      setOauthError(errParam);
    }
    const vid = params.get("videoId");
    if (vid) {
      setInitialVideoId(vid);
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
        const runList = await api.listProjectRuns(myChannel.id);
        setRuns(runList);

        const snapRun = runList.find((r) => r.channelSnapshot != null);
        if (snapRun?.channelSnapshot) {
          setSnapshot(snapRun.channelSnapshot);
        }
        if (myChannel.youtubeUrl) {
          void api
            .getChannelAnalytics(myChannel.id, myChannel.youtubeUrl)
            .then((freshSnap) => setSnapshot(freshSnap))
            .catch(() => null);
        }
      }
    };

    load()
      .catch((err) =>
        setOauthError(err instanceof Error ? err.message : "Failed to initialize Direct Publish tab")
      )
      .finally(() => setLoading(false));
  }, [router]);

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
      pageTitle="Direct Publish to YouTube (Beta)"
      pageSubtitle={channel ? `Channel: ${channel.title}` : "YouTube Data API v3 OAuth"}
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
          oauthError={oauthError}
        />
      </main>
    </StudioShell>
  );
}
