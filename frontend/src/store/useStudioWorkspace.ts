"use client";

import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { getStoredToken } from "@/lib/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { bootstrapWorkspace, refreshChannelSnapshot } from "@/store/workspaceSlice";

export function useStudioWorkspace() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const state = useAppSelector((s) => s.workspace);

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

  const forceRefreshSnapshot = useCallback(async () => {
    if (!state.channel) return;
    await dispatch(
      refreshChannelSnapshot({
        projectId: state.channel.id,
        youtubeUrl: state.channel.youtubeUrl || undefined,
        force: true,
      })
    ).unwrap();
  }, [dispatch, state.channel]);

  return {
    ...state,
    loading: !state.bootstrapped && !state.error,
    forceRefreshSnapshot,
  };
}
