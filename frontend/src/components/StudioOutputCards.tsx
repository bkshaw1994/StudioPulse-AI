"use client";

import {
  AlertTriangle,
  Clock,
  Download,
  Film,
  Hash,
  Loader2,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
} from "lucide-react";
import { ModifierType, PublishingKitDto, SectionType } from "@/types/api";
import { CopyButton } from "./CopyButton";

interface StudioOutputCardsProps {
  kit: PublishingKitDto;
  isShortVideo?: boolean;
  regeneratingSection: SectionType | null;
  onRegenerateSection: (section: SectionType, modifier: ModifierType) => Promise<void>;
}

export function StudioOutputCards({
  kit,
  isShortVideo = false,
  regeneratingSection,
  onRegenerateSection,
}: StudioOutputCardsProps) {
  const seoTitles = kit.seoTitles ?? [];
  const chapters = isShortVideo ? [] : (kit.chapters ?? []);
  const shortsClips = isShortVideo ? [] : (kit.shortsClips ?? []);
  const tags = kit.tags ?? [];
  const socialHooks = kit.socialHooks ?? [];
  const targetKeywords = kit.targetKeywords ?? [];

  const showChapters = !isShortVideo && chapters.length > 0;
  const showShortsExtractor = !isShortVideo && shortsClips.length > 0;

  const youtubeChaptersBlock = chapters
    .map((c) => `${c.timestamp} ${c.title}`)
    .join("\n");

  const youtubeDescriptionExport = [
    kit.seoDescription ?? "",
    ...(showChapters ? ["", "Chapters:", youtubeChaptersBlock] : []),
    "",
    tags.map((t) => `#${t.replace(/\s+/g, "")}`).join(" "),
  ].join("\n");

  const markdownExport = [
    `# StudioPulse Publishing Kit — ${kit.primaryCategory}`,
    "",
    kit.criticSummary ? `> **Critic Review:** ${kit.criticSummary}\n` : "",
    "## Ranked SEO Titles",
    ...seoTitles.map((t, i) => `${i + 1}. **[${t.retentionScore}/100]** ${t.title} — _${t.rationale}_`),
    "",
    `## ${isShortVideo ? "Shorts Caption & Hashtags" : "SEO Description"}`,
    kit.seoDescription ?? "",
    ...(showChapters
      ? [
          "",
          "## Validated YouTube Chapters",
          ...chapters.map((c) => `- **${c.timestamp} ${c.title}**: ${c.summary}`),
        ]
      : []),
    ...(showShortsExtractor
      ? [
          "",
          "## Shorts & Reels Clips",
          ...shortsClips.map(
            (s) => `- **${s.timeRange} | ${s.title}**\n  - Hook: ${s.hookLine}\n  - Crop: ${s.verticalCropNotes}\n  - Overlay: ${s.onScreenText}`
          ),
        ]
      : []),
    "",
    "## Tags",
    tags.join(", "),
    "",
    "## Social Hooks",
    ...socialHooks.map((h) => `- **${h.platform}**: ${h.hook} *(CTA: ${h.cta})*`),
  ].join("\n");

  const notionCsvExport = [
    "Section,Label,ScoreOrTimestamp,Content,Notes",
    ...seoTitles.map((t) =>
      csvRow("Title", "Ranked Title", String(t.retentionScore), t.title, t.rationale)
    ),
    csvRow("Description", isShortVideo ? "YouTube Shorts Caption" : "YouTube SEO Description", "", kit.seoDescription ?? "", ""),
    ...(showChapters
      ? chapters.map((c) => csvRow("Chapter", c.title, c.timestamp, c.summary, ""))
      : []),
    ...(showShortsExtractor
      ? shortsClips.map((s) =>
          csvRow("Short", s.title, s.timeRange, s.hookLine, `${s.verticalCropNotes} | Overlay: ${s.onScreenText}`)
        )
      : []),
    ...socialHooks.map((h) =>
      csvRow("SocialHook", h.platform, "", h.hook, h.cta)
    ),
  ].join("\n");

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Export Bar + Critic Summary */}
      <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-studio-accent/35 bg-studio-accent/10 px-3 py-1 text-xs font-semibold text-studio-accent">
              <Sparkles className="h-3.5 w-3.5" />
              {kit.primaryCategory}
            </span>
            {targetKeywords.slice(0, 4).map((kw) => (
              <span
                key={kw}
                className="rounded-full border border-studio-border bg-studio-bg px-2.5 py-0.5 text-[11px] text-studio-muted"
              >
                {kw}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={youtubeDescriptionExport} label="Copy YouTube Studio Desc" />
            <button
              type="button"
              onClick={() => downloadFile(markdownExport, "studiopulse-kit.md", "text/markdown;charset=utf-8")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-elevated px-2.5 py-1 text-xs font-medium text-studio-ink hover:border-studio-pulse/60"
            >
              <Download className="h-3.5 w-3.5 text-studio-pulse" />
              Markdown .md
            </button>
            <button
              type="button"
              onClick={() => downloadFile(notionCsvExport, "studiopulse-notion.csv", "text/csv;charset=utf-8")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-elevated px-2.5 py-1 text-xs font-medium text-studio-ink hover:border-studio-emerald/60"
            >
              <Download className="h-3.5 w-3.5 text-studio-emerald" />
              Notion CSV
            </button>
          </div>
        </div>

        {kit.criticSummary && (
          <div className="rounded-xl border border-studio-accent/25 bg-studio-accent/5 px-3.5 py-2.5 text-xs text-studio-ink/90">
            <strong className="text-studio-accent">Critic Agent Note:</strong> {kit.criticSummary}
          </div>
        )}
      </div>

      {/* Vision Thumbnail Critique Card */}
      {kit.thumbnailCritique && (
        <section className="rounded-2xl border border-studio-pulse/35 bg-studio-surface p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-studio-ink">Thumbnail &amp; Title Vision Critique</h3>
            <span className="rounded-full bg-studio-pulse/15 border border-studio-pulse/30 px-3 py-0.5 font-mono text-xs font-bold text-studio-pulse">
              Overall: {kit.thumbnailCritique.overallScore}/100
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <ScorePill label="Mobile Legibility" score={kit.thumbnailCritique.mobileLegibilityScore} />
            <ScorePill label="Visual Cleanliness" score={kit.thumbnailCritique.visualClutterScore} />
            <ScorePill label="Focal Contrast" score={kit.thumbnailCritique.focalContrastScore} />
            <ScorePill label="Curiosity Gap" score={kit.thumbnailCritique.curiosityGapScore} />
          </div>

          {kit.thumbnailCritique.redundantTextWarnings.length > 0 && (
            <div className="rounded-xl border border-studio-amber/40 bg-studio-amber/10 p-3 space-y-1">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-amber">
                <AlertTriangle className="h-3.5 w-3.5" />
                Redundant Text Warnings (Thumbnail vs Title)
              </p>
              <ul className="list-disc pl-5 text-xs text-studio-ink/90 space-y-0.5">
                {kit.thumbnailCritique.redundantTextWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-xs text-studio-muted leading-relaxed">{kit.thumbnailCritique.summary}</p>
          {kit.thumbnailCritique.recommendations.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-studio-ink/90 space-y-1">
              {kit.thumbnailCritique.recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Card 1: Ranked SEO Titles */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
        <SectionHeader
          title="Ranked SEO Titles"
          copyText={seoTitles.map((t) => t.title).join("\n")}
          section="TITLES"
          regenerating={regeneratingSection === "TITLES"}
          onRegenerate={onRegenerateSection}
        />
        <div className="space-y-2.5">
          {seoTitles.map((item, idx) => (
            <div
              key={`${idx}-${item.title}`}
              className="rounded-xl border border-studio-border bg-studio-bg p-3.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-studio-accent/15 px-2 py-0.5 font-mono text-[11px] font-bold text-studio-accent">
                      #{idx + 1} &bull; {item.retentionScore}/100
                    </span>
                    <span className="font-mono text-[11px] text-studio-muted">
                      {item.title.length}ch
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-studio-ink">{item.title}</p>
                  <p className="text-xs text-studio-muted">{item.rationale}</p>
                </div>
                <CopyButton text={item.title} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Card 2: Validated Chapters & SEO Description (Chapters omitted for Shorts) */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
        <SectionHeader
          title={showChapters ? "Validated Chapters & SEO Description" : isShortVideo ? "Shorts Caption & Hashtags" : "SEO Description"}
          copyText={youtubeDescriptionExport}
          section="DESCRIPTION"
          regenerating={regeneratingSection === "DESCRIPTION"}
          onRegenerate={onRegenerateSection}
        />

        <div className="whitespace-pre-wrap rounded-xl border border-studio-border bg-studio-bg p-3.5 text-sm leading-relaxed text-studio-ink">
          {kit.seoDescription}
        </div>

        {showChapters && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-emerald">
                <ShieldCheck className="h-3.5 w-3.5" />
                YouTube Chapters Validated (00:00 start, &ge;10s spacing, chronological)
              </span>
              <CopyButton text={youtubeChaptersBlock} label="Copy Chapters" />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {chapters.map((ch, idx) => (
                <div
                  key={`${ch.timestamp}-${idx}`}
                  className="rounded-xl border border-studio-border bg-studio-bg p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded bg-studio-pulse/15 px-2 py-0.5 font-mono text-xs font-semibold text-studio-pulse">
                      <Clock className="h-3 w-3" />
                      {ch.timestamp}
                    </span>
                    <span className="text-xs font-semibold text-studio-ink">{ch.title}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-studio-muted">{ch.summary}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Card 3: Shorts & Reels Clips (only shown for Long-Form videos) */}
      {showShortsExtractor && (
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-3">
          <SectionHeader
            title="Shorts & Reels Timestamp Extractor"
            copyText={shortsClips
              .map((s) => `${s.timeRange} ${s.title}\nHook: ${s.hookLine}\nOverlay: ${s.onScreenText}`)
              .join("\n\n")}
            section="SHORTS"
            regenerating={regeneratingSection === "SHORTS"}
            onRegenerate={onRegenerateSection}
          />
          <div className="grid gap-3 md:grid-cols-2">
            {shortsClips.map((clip, idx) => (
              <div
                key={`${clip.timeRange}-${idx}`}
                className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded bg-studio-rose/15 border border-studio-rose/30 px-2 py-0.5 font-mono text-[11px] font-semibold text-studio-rose">
                    <Film className="h-3 w-3" />
                    {clip.timeRange}
                  </span>
                  <CopyButton text={`${clip.hookLine}\n[Overlay: ${clip.onScreenText}]`} />
                </div>
                <p className="text-sm font-semibold text-studio-ink">{clip.title}</p>
                <p className="text-xs text-studio-pulse">
                  <strong>Hook:</strong> {clip.hookLine}
                </p>
                <p className="text-[11px] text-studio-muted">
                  <strong>Crop:</strong> {clip.verticalCropNotes}
                </p>
                <p className="text-[11px] text-studio-amber">
                  <strong>On-screen text:</strong> {clip.onScreenText}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Card 4: Tags & Social Hooks */}
      <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
        <SectionHeader
          title="Tags & Social Hooks"
          copyText={socialHooks.map((h) => `[${h.platform}]\n${h.hook}\n${h.cta}`).join("\n\n")}
          section="HOOKS"
          regenerating={regeneratingSection === "HOOKS"}
          onRegenerate={onRegenerateSection}
        />

        <div className="grid gap-3 md:grid-cols-3">
          {socialHooks.map((h, idx) => (
            <div
              key={`${h.platform}-${idx}`}
              className="flex flex-col justify-between rounded-xl border border-studio-border bg-studio-bg p-3.5"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-studio-accent">
                    <Megaphone className="h-3.5 w-3.5" />
                    {h.platform}
                  </span>
                  <CopyButton text={`${h.hook}\n\n${h.cta}`} />
                </div>
                <p className="text-xs leading-relaxed text-studio-ink">{h.hook}</p>
              </div>
              <p className="mt-3 border-t border-studio-border pt-2 text-[11px] text-studio-pulse">
                CTA: {h.cta}
              </p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5">
          <div className="flex items-center justify-between mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-ink">
              <Tag className="h-3.5 w-3.5 text-studio-emerald" />
              SEO Tags ({tags.length})
            </span>
            <CopyButton text={tags.join(", ")} label="Copy CSV Tags" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-md border border-studio-border bg-studio-surface px-2 py-0.5 text-[11px] text-studio-muted"
              >
                <Hash className="h-2.5 w-2.5 text-studio-muted/70" />
                {tag}
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function SectionHeader({
  title,
  copyText,
  section,
  regenerating,
  onRegenerate,
}: {
  title: string;
  copyText: string;
  section: SectionType;
  regenerating: boolean;
  onRegenerate: (section: SectionType, modifier: ModifierType) => Promise<void>;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-studio-ink">{title}</h3>
      <div className="flex flex-wrap items-center gap-1.5">
        <CopyButton text={copyText} />
        <button
          type="button"
          disabled={regenerating}
          onClick={() => onRegenerate(section, "DEFAULT")}
          className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-elevated px-2.5 py-1 text-xs font-medium text-studio-ink hover:border-studio-accent disabled:opacity-50"
        >
          {regenerating ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCw className="h-3 w-3" />
          )}
          Regenerate
        </button>
        <button
          type="button"
          disabled={regenerating}
          onClick={() => onRegenerate(section, "PUNCHIER")}
          className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-xs text-studio-accent hover:border-studio-accent disabled:opacity-50"
        >
          Make Punchier
        </button>
        <button
          type="button"
          disabled={regenerating}
          onClick={() => onRegenerate(section, "SHORTER")}
          className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-xs text-studio-pulse hover:border-studio-pulse disabled:opacity-50"
        >
          Make Shorter
        </button>
      </div>
    </div>
  );
}

function ScorePill({ label, score }: { label: string; score: number }) {
  return (
    <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
      <p className="text-[11px] text-studio-muted">{label}</p>
      <p className="mt-1 font-mono text-lg font-bold text-studio-ink">{score}/100</p>
    </div>
  );
}

function csvRow(...cols: string[]): string {
  return cols
    .map((col) => `"${(col ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`)
    .join(",");
}
