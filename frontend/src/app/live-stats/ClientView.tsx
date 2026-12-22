"use client";

import Link from "next/link";
import { useMemo } from "react";
import { DollarSign, Eye, MessageSquare, ThumbsUp, Tv, Users } from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingState } from "@/components/LoadingState";
import { computeLiveStatsSummary } from "@/lib/liveStats";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";

export default function LiveStatsPage() {
  const {
    user,
    channel,
    snapshot,
    aiStatus,
    loading,
    loadingSnapshot: refreshing,
    error: workspaceError,
  } = useStudioWorkspace();

  const error = workspaceError;
  const summary = useMemo(() => computeLiveStatsSummary(snapshot), [snapshot]);

  if (loading) {
    return <StudioLoadingState />;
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
      label: "Live Likes",
      value: summary.likesDisplay,
      icon: ThumbsUp,
      accentClass: "text-studio-rose",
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
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-studio-emerald/35 bg-studio-emerald/10 px-2.5 py-1.5 text-[11px] font-semibold text-studio-emerald">
            <span className="h-2 w-2 rounded-full bg-studio-emerald animate-pulse" />
            Live
          </span>
        ) : undefined
      }
    >
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 py-8 flex flex-col justify-center">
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
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6"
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
