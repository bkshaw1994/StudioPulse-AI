"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { api, getStoredToken } from "@/lib/api";
import { getLongFormVideos } from "@/lib/shortsQueue";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  bootstrapWorkspace,
  refreshChannelSnapshot,
  refreshInstagramWorkspace,
} from "@/store/workspaceSlice";

const AUTO_QUEUE_KEY = "studiopulse_auto_queue_shorts";
const SEEN_LONG_IDS_KEY = "studiopulse_seen_long_video_ids";

export function useStudioWorkspace() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const state = useAppSelector((s) => s.workspace);
  const autoSyncDoneRef = useRef(false);

  useEffect(() => {
    if (!getStoredToken()) {
      router.replace("/login");
      return;
    }
    if (!state.bootstrapped && !state.loadingBootstrap) {
      void dispatch(bootstrapWorkspace());
    }
  }, [router, dispatch, state.bootstrapped, state.loadingBootstrap]);

  useEffect(() => {
    if (
      state.bootstrapped &&
      state.channel?.youtubeUrl &&
      !state.loadingSnapshot &&
      !state.lastSnapshotFetchedAt
    ) {
      void dispatch(
        refreshChannelSnapshot({
          projectId: state.channel.id,
          youtubeUrl: state.channel.youtubeUrl,
        })
      );
    }
  }, [
    dispatch,
    state.bootstrapped,
    state.channel,
    state.loadingSnapshot,
    state.lastSnapshotFetchedAt,
  ]);

  useEffect(() => {
    if (
      !state.bootstrapped ||
      !state.user ||
      !state.channel ||
      !state.snapshot?.videos?.length ||
      autoSyncDoneRef.current
    ) {
      return;
    }
    const userAutoQueueKey = `${AUTO_QUEUE_KEY}:${state.user.id}`;
    const userSeenIdsKey = `${SEEN_LONG_IDS_KEY}:${state.user.id}`;
    try {
      if (window.localStorage.getItem(userAutoQueueKey) === "0") {
        return;
      }
      autoSyncDoneRef.current = true;
      const longVideos = getLongFormVideos(state.snapshot.videos);
      if (longVideos.length === 0) return;

      const rawSeen = window.localStorage.getItem(userSeenIdsKey);
      const seenIds = new Set<string>(rawSeen ? (JSON.parse(rawSeen) as string[]) : []);
      const candidates =
        seenIds.size === 0
          ? longVideos.slice(0, 1)
          : longVideos.filter((v) => !seenIds.has(v.videoId));

      window.localStorage.setItem(
        userSeenIdsKey,
        JSON.stringify(longVideos.map((v) => v.videoId))
      );

      if (candidates.length > 0) {
        void api
          .syncNewLongUploads({
            videos: candidates.map((v) => ({
              videoId: v.videoId,
              title: v.title,
              thumbnailUrl: v.thumbnailUrl,
              durationSeconds: v.durationSeconds ?? 0,
            })),
            tone: state.channel.defaultTone,
          })
          .catch(() => {
            // Best-effort auto-queue for newly uploaded long videos
          });
      }
    } catch {
      // Ignore storage/parse errors
    }
  }, [state.bootstrapped, state.user, state.channel, state.snapshot]);

  const forceRefreshSnapshot = useCallback(async () => {
    if (!state.channel) return;
    autoSyncDoneRef.current = false;
    await dispatch(
      refreshChannelSnapshot({
        projectId: state.channel.id,
        youtubeUrl: state.channel.youtubeUrl || undefined,
        force: true,
      })
    ).unwrap();
  }, [dispatch, state.channel]);

  const refreshInstagram = useCallback(
    async (silent = false) => {
      await dispatch(refreshInstagramWorkspace({ silent }));
    },
    [dispatch]
  );

  return {
    ...state,
    loading: !state.bootstrapped && !state.error,
    forceRefreshSnapshot,
    refreshInstagram,
  };
}
