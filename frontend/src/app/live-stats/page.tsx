"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  DollarSign,
  Eye,
  Loader2,
  MessageSquare,
  RefreshCw,
  Tv,
  Users,
} from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import { computeLiveStatsSummary } from "@/lib/liveStats";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

const LIVE_POLL_INTERVAL_MS = 30_000;

export default function LiveStatsPage() {
  const {
    user,
    channel,
    snapshot,
    aiStatus,
    loading,
    loadingSnapshot: refreshing,
    error: workspaceError,
    forceRefreshSnapshot,
  } = useStudioWorkspace();

  const [localError, setLocalError] = useState<string | null>(null);
  const error = localError ?? workspaceError;

  const handleRefresh = async () => {
    setLocalError(null);
    try {
      await forceRefreshSnapshot();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to refresh live stats");
    }
  };

  useEffect(() => {
    if (!channel) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void forceRefreshSnapshot().catch(() => {
          // Keep last displayed metrics on transient poll errors
        });
      }
    }, LIVE_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [channel, forceRefreshSnapshot]);

  const summary = useMemo(() => computeLiveStatsSummary(snapshot), [snapshot]);

  if (loading) {
    return (
      <div className="min-h-screen bg-studio-bg flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-studio-accent" />
      </div>
    );
  }

  const blocks = [
    {
      label: "Live Subscribers",
      value: summary.subscribersDisplay,
      icon: Users,
      accentClass: "text-studio-emerald",
    },
    {
      label: "Live Views",
      value: summary.viewsDisplay,
      icon: Eye,
      accentClass: "text-studio-accent",
    },
    {
      label: "Live Money Earned",
      value: summary.moneyEarnedDisplay,
      icon: DollarSign,
      accentClass: "text-studio-amber",
    },
    {
      label: "Live Comments",
      value: summary.commentsDisplay,
      icon: MessageSquare,
      accentClass: "text-studio-pulse",
    },
  ];

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Live Stats"
      pageSubtitle={channel?.youtubeUrl || undefined}
      headerActions={
        channel ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-studio-emerald/35 bg-studio-emerald/10 px-2.5 py-1.5 text-[11px] font-semibold text-studio-emerald">
              <span className="h-2 w-2 rounded-full bg-studio-emerald animate-pulse" />
              Live
            </span>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        ) : undefined
      }
    >
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 sm:px-6 py-8 flex flex-col justify-center">
        {error && (
          <div className="mb-6 rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-sm text-studio-rose">
            {error}
          </div>
        )}

        {!channel ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface p-10 text-center">
            <Tv className="h-8 w-8 text-studio-accent mx-auto mb-3" />
            <p className="text-sm font-medium text-studio-ink mb-4">
              Connect your YouTube channel first to view live stats.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink"
            >
              Go to Channel Studio
            </Link>
          </div>
        ) : (
          <section
            aria-label="Live channel stats"
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6"
          >
            {blocks.map((block) => {
              const Icon = block.icon;
              return (
                <div
                  key={block.label}
                  className="rounded-2xl border border-studio-border bg-studio-surface p-6 sm:p-8 flex flex-col justify-between gap-5 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
                      {block.label}
                    </span>
                    <Icon className={`h-5 w-5 shrink-0 ${block.accentClass}`} />
                  </div>

                  <div>
                    <p className="text-3xl sm:text-4xl font-bold tracking-tight text-studio-ink font-mono tabular-nums break-all">
                      {refreshing && !snapshot ? "..." : block.value}
                    </p>
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </main>
    </StudioShell>
  );
}
