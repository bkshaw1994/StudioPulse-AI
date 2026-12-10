"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Image as ImageIcon, Loader2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";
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
        } else if (myChannel.youtubeUrl) {
          const fresh = await api
            .getChannelAnalytics(myChannel.id, myChannel.youtubeUrl)
            .catch(() => null);
          if (fresh) setSnapshot(fresh);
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
    <div className="min-h-screen bg-studio-bg text-studio-ink flex flex-col">
      <Navbar user={user} aiConfigured={aiStatus?.configured} />

      <div className="border-b border-studio-border bg-studio-surface/75">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-muted hover:border-studio-accent hover:text-studio-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Channel Studio
            </Link>
            <h1 className="inline-flex items-center gap-2 text-sm font-bold text-studio-ink">
              <ImageIcon className="h-4 w-4 text-studio-pulse" />
              Thumbnail Studio
            </h1>
          </div>

          {channel && (
            <span className="text-xs text-studio-muted">
              Channel: <strong className="text-studio-ink">{channel.title}</strong>
            </span>
          )}
        </div>
      </div>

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
    </div>
  );
}
