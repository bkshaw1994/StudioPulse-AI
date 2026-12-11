"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import { ThumbnailStudioPanel } from "@/components/ThumbnailStudioPanel";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

export default function ThumbnailStudioPage() {
  const { user, channel, snapshot, aiStatus, loading, error } = useStudioWorkspace();
  const [initialVideoId, setInitialVideoId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const vid = new URLSearchParams(window.location.search).get("videoId");
      if (vid) setInitialVideoId(vid);
    }
  }, []);

  const selectedModel = aiStatus?.primaryModel ?? "";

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
