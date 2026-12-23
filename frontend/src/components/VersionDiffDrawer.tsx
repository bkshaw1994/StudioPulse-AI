"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Check, GitCompare, RotateCcw, X } from "lucide-react";
import { formatUtcDateTime } from "@/components/HydrationSafeDateTime";
import { GenerationRunResponse, PublishingKitDto } from "@/types/api";

interface VersionDiffDrawerProps {
  open: boolean;
  runs: GenerationRunResponse[];
  activeRun: GenerationRunResponse | null;
  onClose: () => void;
  onRestoreRun: (run: GenerationRunResponse) => void;
  onCherryPickSection: (
    section: "seoTitles" | "seoDescription" | "chapters" | "shortsClips" | "socialHooks",
    sourceKit: PublishingKitDto
  ) => void;
}

export function VersionDiffDrawer({
  open,
  runs,
  activeRun,
  onClose,
  onRestoreRun,
  onCherryPickSection,
}: VersionDiffDrawerProps) {
  const [leftRunId, setLeftRunId] = useState<string>("");
  const [rightRunId, setRightRunId] = useState<string>("");

  const effectiveLeftId = leftRunId || runs[1]?.id || runs[0]?.id || "";
  const effectiveRightId = rightRunId || activeRun?.id || runs[0]?.id || "";

  const leftRun = useMemo(
    () => runs.find((r) => r.id === effectiveLeftId) ?? null,
    [runs, effectiveLeftId]
  );
  const rightRun = useMemo(
    () => runs.find((r) => r.id === effectiveRightId) ?? null,
    [runs, effectiveRightId]
  );

  if (!open) return null;

  const leftKit = leftRun?.publishingKit ?? null;
  const rightKit = rightRun?.publishingKit ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Version Diff & Cherry-Pick"
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
    >
      <div className="flex h-full w-full max-w-4xl flex-col border-l border-studio-border bg-studio-surface shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-studio-border px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <GitCompare className="h-5 w-5 text-studio-pulse" />
            <div>
              <h3 className="text-base font-semibold text-studio-ink">Version Diff &amp; Cherry-Pick</h3>
              <p className="text-xs text-studio-muted">
                Compare any two GenerationRun snapshots side-by-side and restore or cherry-pick sections.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close diff drawer"
            onClick={onClose}
            className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-elevated hover:text-studio-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selectors */}
        <div className="grid gap-4 border-b border-studio-border bg-studio-bg/60 px-4 sm:px-6 py-4 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
              Baseline Snapshot (Run A)
            </label>
            <select
              value={effectiveLeftId}
              onChange={(e) => setLeftRunId(e.target.value)}
              className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.runType} &bull; {formatUtcDateTime(r.createdAt, "time")} ({r.modelUsed})
                </option>
              ))}
            </select>
            {leftRun && (
              <button
                type="button"
                onClick={() => {
                  onRestoreRun(leftRun);
                  onClose();
                }}
                className="mt-2 inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-elevated px-2.5 py-1 text-[11px] text-studio-ink hover:border-studio-accent"
              >
                <RotateCcw className="h-3 w-3" />
                Restore Run A
              </button>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
              Comparison Snapshot (Run B)
            </label>
            <select
              value={effectiveRightId}
              onChange={(e) => setRightRunId(e.target.value)}
              className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.runType} &bull; {formatUtcDateTime(r.createdAt, "time")} ({r.modelUsed})
                </option>
              ))}
            </select>
            {rightRun && (
              <button
                type="button"
                onClick={() => {
                  onRestoreRun(rightRun);
                  onClose();
                }}
                className="mt-2 inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-elevated px-2.5 py-1 text-[11px] text-studio-ink hover:border-studio-accent"
              >
                <RotateCcw className="h-3 w-3" />
                Restore Run B
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {!leftKit || !rightKit ? (
            <div className="rounded-xl border border-dashed border-studio-border p-8 text-center text-sm text-studio-muted">
              Select two runs with structured publishing kits to compare diffs.
            </div>
          ) : (
            <>
              <DiffSection
                title="Ranked SEO Titles"
                changed={
                  JSON.stringify(leftKit.seoTitles) !== JSON.stringify(rightKit.seoTitles)
                }
                leftContent={leftKit.seoTitles.map((t) => `[${t.retentionScore}] ${t.title}`).join("\n")}
                rightContent={rightKit.seoTitles.map((t) => `[${t.retentionScore}] ${t.title}`).join("\n")}
                onPickLeft={() => onCherryPickSection("seoTitles", leftKit)}
                onPickRight={() => onCherryPickSection("seoTitles", rightKit)}
              />

              <DiffSection
                title="SEO Description"
                changed={leftKit.seoDescription !== rightKit.seoDescription}
                leftContent={leftKit.seoDescription}
                rightContent={rightKit.seoDescription}
                onPickLeft={() => onCherryPickSection("seoDescription", leftKit)}
                onPickRight={() => onCherryPickSection("seoDescription", rightKit)}
              />

              <DiffSection
                title="YouTube Chapters"
                changed={
                  JSON.stringify(leftKit.chapters) !== JSON.stringify(rightKit.chapters)
                }
                leftContent={leftKit.chapters.map((c) => `${c.timestamp} ${c.title}`).join("\n")}
                rightContent={rightKit.chapters.map((c) => `${c.timestamp} ${c.title}`).join("\n")}
                onPickLeft={() => onCherryPickSection("chapters", leftKit)}
                onPickRight={() => onCherryPickSection("chapters", rightKit)}
              />

              <DiffSection
                title="Shorts & Reels Clips"
                changed={
                  JSON.stringify(leftKit.shortsClips) !== JSON.stringify(rightKit.shortsClips)
                }
                leftContent={leftKit.shortsClips.map((s) => `${s.timeRange} — ${s.title}: ${s.hookLine}`).join("\n")}
                rightContent={rightKit.shortsClips.map((s) => `${s.timeRange} — ${s.title}: ${s.hookLine}`).join("\n")}
                onPickLeft={() => onCherryPickSection("shortsClips", leftKit)}
                onPickRight={() => onCherryPickSection("shortsClips", rightKit)}
              />

              <DiffSection
                title="Social Hooks"
                changed={
                  JSON.stringify(leftKit.socialHooks) !== JSON.stringify(rightKit.socialHooks)
                }
                leftContent={leftKit.socialHooks.map((h) => `[${h.platform}] ${h.hook}`).join("\n")}
                rightContent={rightKit.socialHooks.map((h) => `[${h.platform}] ${h.hook}`).join("\n")}
                onPickLeft={() => onCherryPickSection("socialHooks", leftKit)}
                onPickRight={() => onCherryPickSection("socialHooks", rightKit)}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DiffSection({
  title,
  changed,
  leftContent,
  rightContent,
  onPickLeft,
  onPickRight,
}: {
  title: string;
  changed: boolean;
  leftContent: string;
  rightContent: string;
  onPickLeft: () => void;
  onPickRight: () => void;
}) {
  return (
    <div className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ArrowLeftRight className="h-4 w-4 text-studio-accent" />
          <h4 className="text-sm font-semibold text-studio-ink">{title}</h4>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
            changed
              ? "bg-studio-amber/15 text-studio-amber border border-studio-amber/30"
              : "bg-studio-emerald/10 text-studio-emerald border border-studio-emerald/30"
          }`}
        >
          {changed ? "Modified" : "Identical"}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-lg border border-studio-border bg-studio-surface p-3">
          <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-studio-muted">
            {leftContent || "—"}
          </pre>
          <button
            type="button"
            onClick={onPickLeft}
            className="mt-3 inline-flex items-center justify-center gap-1 rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-[11px] font-medium text-studio-accent hover:border-studio-accent"
          >
            <Check className="h-3 w-3" />
            Cherry-Pick A
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-studio-border bg-studio-surface p-3">
          <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-studio-ink">
            {rightContent || "—"}
          </pre>
          <button
            type="button"
            onClick={onPickRight}
            className="mt-3 inline-flex items-center justify-center gap-1 rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-[11px] font-medium text-studio-pulse hover:border-studio-pulse"
          >
            <Check className="h-3 w-3" />
            Cherry-Pick B
          </button>
        </div>
      </div>
    </div>
  );
}
