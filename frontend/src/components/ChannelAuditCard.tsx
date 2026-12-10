"use client";

import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  Flame,
  Lightbulb,
  MessageSquarePlus,
  Sparkles,
  ThumbsUp,
  Tv,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { ChannelAuditDto } from "@/types/api";
import { CopyButton } from "./CopyButton";

interface ChannelAuditCardProps {
  audit: ChannelAuditDto;
}

export function ChannelAuditCard({ audit }: ChannelAuditCardProps) {
  const markdownExport = [
    `# YouTube Channel Growth Audit — ${audit.channelName}`,
    `**Niche:** ${audit.detectedNiche}`,
    `**Scores:** Overall ${audit.overallHealthScore}/100 | Engagement ${audit.engagementScore}/100 | Packaging ${audit.packagingScore}/100 | Consistency ${audit.consistencyScore}/100`,
    "",
    `## Executive Summary`,
    audit.executiveSummary,
    "",
    "## What Is Working",
    ...audit.whatIsWorking.map((w) => `- ${w}`),
    "",
    "## Critical Engagement Gaps",
    ...audit.criticalGaps.map((g) => `- ${g}`),
    "",
    "## Recent Video Title Upgrades",
    ...audit.titleUpgrades.map(
      (u) => `- **Before:** ${u.currentTitle}\n  **After:** ${u.upgradedTitle}\n  **Why:** ${u.reason}`
    ),
    "",
    "## Interaction & Comment Boosters",
    ...audit.interactionBoosters.map(
      (b) => `- **${b.tactic}**\n  Template: ${b.templateOrExample}\n  Impact: ${b.expectedImpact}`
    ),
    "",
    "## Channel Profile Updates",
    `- **Banner Tagline:** ${audit.profileUpdates.suggestedBannerTagline}`,
    `- **Cadence:** ${audit.profileUpdates.recommendedCadence}`,
    `- **About Bio:** ${audit.profileUpdates.updatedAboutBio}`,
    `- **Keywords:** ${audit.profileUpdates.channelKeywords.join(", ")}`,
    "",
    "## Next High-Engagement Video Ideas",
    ...audit.nextVideoIdeas.map(
      (v, i) => `${i + 1}. **${v.title}** (${v.format})\n   - Hook: ${v.hook}\n   - Why it engages: ${v.whyItEngages}`
    ),
    ...(audit.growthPlaybook
      ? [
          "",
          "## Ideas to Increase Views",
          ...audit.growthPlaybook.increaseViewsIdeas.map((x) => `- ${x}`),
          "",
          "## Ideas to Increase Likes",
          ...audit.growthPlaybook.increaseLikesIdeas.map((x) => `- ${x}`),
          "",
          "## Ideas to Increase Subscribers",
          ...audit.growthPlaybook.increaseSubscribersIdeas.map((x) => `- ${x}`),
        ]
      : []),
  ].join("\n");

  const handleDownload = () => {
    const blob = new Blob([markdownExport], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "studiopulse-channel-audit.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header & Scores */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Tv className="h-4 w-4 text-studio-accent" />
              <h2 className="text-lg font-bold text-studio-ink">{audit.channelName}</h2>
            </div>
            <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-studio-accent/35 bg-studio-accent/10 px-2.5 py-0.5 text-[11px] font-medium text-studio-accent">
              <Sparkles className="h-3 w-3" />
              {audit.detectedNiche}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={markdownExport} label="Copy Audit" />
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-elevated px-2.5 py-1 text-xs font-medium text-studio-ink hover:border-studio-pulse/60"
            >
              <Download className="h-3.5 w-3.5 text-studio-pulse" />
              Export .md
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <MetricBox label="Channel Health" score={audit.overallHealthScore} />
          <MetricBox label="Interaction & Engagement" score={audit.engagementScore} />
          <MetricBox label="Title Packaging" score={audit.packagingScore} />
          <MetricBox label="Upload Consistency" score={audit.consistencyScore} />
        </div>

        <p className="rounded-xl border border-studio-border bg-studio-bg p-3.5 text-xs leading-relaxed text-studio-ink">
          {audit.executiveSummary}
        </p>
      </section>

      {/* Growth Playbook: Views, Likes & Subscribers */}
      {audit.growthPlaybook && (
        <section className="rounded-2xl border border-studio-accent/35 bg-studio-surface p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-studio-ink">
              Growth Playbook: Increase Views, Likes &amp; Subscribers
            </h3>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-pulse">
                  <Eye className="h-4 w-4" />
                  Increase Views
                </span>
                <CopyButton text={audit.growthPlaybook.increaseViewsIdeas.join("\n")} />
              </div>
              <ul className="space-y-1.5 text-xs text-studio-ink/90 list-disc pl-4">
                {audit.growthPlaybook.increaseViewsIdeas.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-amber">
                  <ThumbsUp className="h-4 w-4" />
                  Increase Likes
                </span>
                <CopyButton text={audit.growthPlaybook.increaseLikesIdeas.join("\n")} />
              </div>
              <ul className="space-y-1.5 text-xs text-studio-ink/90 list-disc pl-4">
                {audit.growthPlaybook.increaseLikesIdeas.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-studio-border bg-studio-bg p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-emerald">
                  <UserPlus className="h-4 w-4" />
                  Increase Subscribers
                </span>
                <CopyButton text={audit.growthPlaybook.increaseSubscribersIdeas.join("\n")} />
              </div>
              <ul className="space-y-1.5 text-xs text-studio-ink/90 list-disc pl-4">
                {audit.growthPlaybook.increaseSubscribersIdeas.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Strengths vs Critical Gaps */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-2.5">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-studio-emerald">
            <CheckCircle2 className="h-4 w-4" />
            What Is Working
          </h3>
          <ul className="space-y-1.5 text-xs text-studio-ink/90 list-disc pl-4">
            {audit.whatIsWorking.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-2.5">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-studio-amber">
            <AlertCircle className="h-4 w-4" />
            Critical Gaps Hurting Engagement
          </h3>
          <ul className="space-y-1.5 text-xs text-studio-ink/90 list-disc pl-4">
            {audit.criticalGaps.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>
      </div>

      {/* Title Upgrades */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
        <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-studio-ink">
          <Flame className="h-4 w-4 text-studio-rose" />
          Recent Video Title Upgrades (Higher CTR &amp; Clicks)
        </h3>
        <div className="space-y-3">
          {audit.titleUpgrades.map((u, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-2"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-[11px] text-studio-muted line-through">
                    {u.currentTitle}
                  </p>
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-studio-ink">
                    <ArrowRight className="h-3.5 w-3.5 text-studio-accent shrink-0" />
                    {u.upgradedTitle}
                  </p>
                </div>
                <CopyButton text={u.upgradedTitle} />
              </div>
              <p className="text-xs text-studio-muted">{u.reason}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interaction & Engagement Boosters */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
        <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-studio-ink">
          <MessageSquarePlus className="h-4 w-4 text-studio-pulse" />
          Interaction &amp; Comment Boosters (Copy-Paste Templates)
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          {audit.interactionBoosters.map((b, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-2"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-studio-accent">{b.tactic}</span>
                  <CopyButton text={b.templateOrExample} />
                </div>
                <p className="rounded-lg border border-studio-border bg-studio-surface p-2.5 text-xs text-studio-ink">
                  {b.templateOrExample}
                </p>
              </div>
              <p className="text-[11px] text-studio-muted">
                <strong>Expected Impact:</strong> {b.expectedImpact}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Channel Profile Updates */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-studio-ink">
            <UserCheck className="h-4 w-4 text-studio-emerald" />
            Channel Profile, Bio &amp; Cadence Updates
          </h3>
          <CopyButton text={audit.profileUpdates.updatedAboutBio} label="Copy Bio" />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
            <p className="text-[11px] uppercase tracking-wider text-studio-muted">Banner Tagline</p>
            <p className="mt-1 text-xs font-semibold text-studio-ink">
              {audit.profileUpdates.suggestedBannerTagline}
            </p>
          </div>
          <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
            <p className="text-[11px] uppercase tracking-wider text-studio-muted">Recommended Cadence</p>
            <p className="mt-1 text-xs font-semibold text-studio-ink">
              {audit.profileUpdates.recommendedCadence}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-studio-muted mb-1">Updated About Bio</p>
          <p className="text-xs leading-relaxed text-studio-ink whitespace-pre-wrap">
            {audit.profileUpdates.updatedAboutBio}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {audit.profileUpdates.channelKeywords.map((kw) => (
            <span
              key={kw}
              className="rounded-md border border-studio-border bg-studio-bg px-2.5 py-0.5 text-[11px] text-studio-muted"
            >
              {kw}
            </span>
          ))}
        </div>
      </section>

      {/* Next 5 High-Engagement Video Ideas */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
        <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-studio-ink">
          <Lightbulb className="h-4 w-4 text-studio-amber" />
          Next High-Engagement Video Ideas
        </h3>
        <div className="space-y-2.5">
          {audit.nextVideoIdeas.map((idea, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-studio-accent/15 px-2 py-0.5 text-[11px] font-semibold text-studio-accent">
                    {idea.format}
                  </span>
                  <span className="text-sm font-semibold text-studio-ink">{idea.title}</span>
                </div>
                <CopyButton text={`${idea.title}\nHook: ${idea.hook}`} />
              </div>
              <p className="text-xs text-studio-pulse">
                <strong>Opening Hook:</strong> {idea.hook}
              </p>
              <p className="text-[11px] text-studio-muted">{idea.whyItEngages}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function MetricBox({ label, score }: { label: string; score: number }) {
  return (
    <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
      <p className="text-[11px] text-studio-muted">{label}</p>
      <p className="mt-1 font-mono text-lg font-bold text-studio-ink">{score}/100</p>
    </div>
  );
}
