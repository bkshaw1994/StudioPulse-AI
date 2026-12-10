"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import { ThumbnailStudioPanel } from "@/components/ThumbnailStudioPanel";
import { api, getStoredToken } from "@/lib/api";
import {
  AiStatusResponse,
  ChannelSnapshotDto,
  ProjectResponse,
  UserSummary,
} from "@/types/api";

export default function ThumbnailStudioPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [channel, setChannel] = useState<ProjectResponse | null>(null);
  const [snapshot, setSnapshot] = useState<ChannelSnapshotDto | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [selectedModel, setSelectedModel] = useState("");
  const [initialVideoId, setInitialVideoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const vid = new URLSearchParams(window.location.search).get("videoId");
      if (vid) setInitialVideoId(vid);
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
      setSelectedModel(ai.primaryModel);

      if (myChannel) {
        const runs = await api.listProjectRuns(myChannel.id);
        const snapRun = runs.find((r) => r.channelSnapshot != null);
        if (snapRun?.channelSnapshot) {
          setSnapshot(snapRun.channelSnapshot);
        }
        if (myChannel.youtubeUrl) {
          void api
            .getChannelAnalytics(myChannel.id, myChannel.youtubeUrl)
            .then((fresh) => setSnapshot(fresh))
            .catch(() => null);
        }
      }
    };

    load()
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load Thumbnail Studio"))
      .finally(() => setLoading(false));
  }, [router]);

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
      pageTitle="Thumbnail Studio"
      pageSubtitle={channel ? `Channel: ${channel.title}` : "CTR Audit & 16:9 Thumbnail Generator"}
      backHref="/video-analytics"
      backLabel="Content Analytics"
    >
      <main className="mx-auto w-full max-w-[1320px] px-4 sm:px-6 py-6 space-y-4">
        {error && (
          <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
            {error}
          </div>
        )}

        <ThumbnailStudioPanel
          projectId={channel?.id}
          initialVideo={initialVideo}
          availableVideos={availableVideos}
          tone={channel?.defaultTone}
          selectedModel={selectedModel}
        />
      </main>
    </StudioShell>
  );
}
