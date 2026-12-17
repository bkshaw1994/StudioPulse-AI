"use client";

import { useEffect, useState } from "react";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingState } from "@/components/LoadingState";
import { ThumbnailStudioPanel } from "@/components/ThumbnailStudioPanel";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

export default function ThumbnailStudioPage() {
  const { user, channel, snapshot, aiStatus, loading, error } = useStudioWorkspace();
  const [initialVideoId, setInitialVideoId] = useState<string | null>(null);
  const [defaultVideoId, setDefaultVideoId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const vid = new URLSearchParams(window.location.search).get("videoId");
      if (vid) setInitialVideoId(vid);
    }
  }, []);

  const selectedModel = aiStatus?.primaryModel ?? "";

  const availableVideos = snapshot?.videos ?? [];
  useEffect(() => {
    if (!initialVideoId && !defaultVideoId && availableVideos.length > 0) {
      setDefaultVideoId(availableVideos[0].videoId);
    }
  }, [initialVideoId, defaultVideoId, availableVideos]);

  const selectedVideoId = initialVideoId ?? defaultVideoId;
  const initialVideo = selectedVideoId
    ? availableVideos.find((v) => v.videoId === selectedVideoId) ?? null
    : null;

  if (loading) {
    return <StudioLoadingState />;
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
