"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Film,
  KeyRound,
  Sparkles,
  Tv2,
  X,
} from "lucide-react";

interface OnboardingTutorialModalProps {
  open: boolean;
  youtubeChannelUrl?: string | null;
  channelTitle?: string | null;
  saving?: boolean;
  onComplete: () => Promise<void> | void;
  onClose: () => void;
}

interface TutorialStep {
  id: string;
  badge: string;
  title: string;
  summary: string;
  highlights: string[];
  actionLabel: string;
  actionHref: string;
  icon: typeof Tv2;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: "channel",
    badge: "Step 1 of 5 · Workspace Sync",
    title: "Welcome to StudioPulse AI",
    summary:
      "Your YouTube channel URL or Google OAuth connection is saved to your creator profile and synced across PostgreSQL and Supabase.",
    highlights: [
      "Sign up with a Channel URL for analytics, or a Google OAuth token to also unlock live video editing and direct Shorts posting.",
      "Your channel videos, engagement stats, and metadata sync straight into your Studio Home.",
      "Need to connect or upgrade OAuth write permissions later? Visit Direct Publish anytime.",
    ],
    actionLabel: "Go to Studio Home",
    actionHref: "/dashboard",
    icon: Tv2,
  },
  {
    id: "publishing-kit",
    badge: "Step 2 of 5 · AI Publishing Kit",
    title: "Turn raw transcripts into full launch kits",
    summary:
      "Follow the 3-step Studio workflow to pick a source video, paste transcripts or rough notes, and generate structured titles, chapters, SEO tags, descriptions, and social hooks.",
    highlights: [
      "Compare multiple generation runs side by side with the Version Diff drawer.",
      "Stream live rewrites word-by-word and copy ready-to-paste YouTube sections in one click.",
      "Every generation run and prompt history stays persisted per creator.",
    ],
    actionLabel: "Open AI Publishing Kit",
    actionHref: "/dashboard",
    icon: Sparkles,
  },
  {
    id: "analytics",
    badge: "Step 3 of 5 · Growth & Timing",
    title: "Track best upload times & day-wise data",
    summary:
      "Use Analytics to spot when your audience is most active, inspect day-by-day views and engagement velocity, and time every launch for higher click-through.",
    highlights: [
      "Surface recommended upload windows based on recent channel cadence.",
      "Review top-performing videos and spot topics worth turning into follow-ups or Shorts.",
      "Compare day-wise performance metrics without leaving your studio workspace.",
    ],
    actionLabel: "Explore Analytics",
    actionHref: "/channel-analytics",
    icon: BarChart3,
  },
  {
    id: "shorts-thumbnails",
    badge: "Step 4 of 5 · Shorts & Visuals",
    title: "Queue 9:16 Shorts & craft Thumbnail concepts",
    summary:
      "Clip winning moments into vertical 9:16 Shorts and generate high-contrast thumbnail concepts paired with punchy title hooks.",
    highlights: [
      "Queue timestamps from long-form uploads into your Shorts Queue for batch publishing.",
      "Preview aspect-ratio-safe framing before exporting or scheduling.",
      "Test thumbnail copy angles alongside your SEO titles inside Thumbnail Studio.",
    ],
    actionLabel: "Open Shorts Queue",
    actionHref: "/shorts-queue",
    icon: Film,
  },
  {
    id: "automation-byok",
    badge: "Step 5 of 5 · Automation & BYOK",
    title: "Direct Publish, Auto-Reply & Bring Your Own Key",
    summary:
      "Connect your Gemini API key and YouTube OAuth settings in Settings to unlock direct metadata publishing and AI-assisted comment auto-replies.",
    highlights: [
      "Store encrypted creator credentials (BYOK) safely with full account deletion control.",
      "Push approved titles, descriptions, and tags directly to your YouTube videos.",
      "Configure guardrailed comment auto-reply rules to engage viewers faster.",
    ],
    actionLabel: "Configure Settings",
    actionHref: "/settings",
    icon: KeyRound,
  },
];

export function OnboardingTutorialModal({
  open,
  youtubeChannelUrl,
  channelTitle,
  saving = false,
  onComplete,
  onClose,
}: Readonly<OnboardingTutorialModalProps>) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const step = TUTORIAL_STEPS[stepIndex];
  const StepIcon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;

  const handleFinish = async () => {
    await onComplete();
  };

  return (
    <dialog
      open
      aria-modal="true"
      aria-labelledby="onboarding-tutorial-title"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-center justify-center border-0 bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-studio-border bg-studio-panel shadow-2xl">
        {/* Progress bar */}
        <div className="h-1.5 w-full bg-studio-bg">
          <div
            className="h-full bg-studio-accent transition-all duration-300"
            style={{ width: `${((stepIndex + 1) / TUTORIAL_STEPS.length) * 100}%` }}
          />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-studio-border px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-studio-accent/15 text-studio-accent">
              <StepIcon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-studio-accent">
                {step.badge}
              </p>
              <h2
                id="onboarding-tutorial-title"
                className="text-lg font-semibold text-studio-ink sm:text-xl"
              >
                {step.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close tutorial"
            className="rounded-lg p-1.5 text-studio-muted transition hover:bg-studio-bg hover:text-studio-ink disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 px-6 py-5">
          {stepIndex === 0 && (channelTitle || youtubeChannelUrl) && (
            <div className="rounded-xl border border-studio-accent/30 bg-studio-accent/10 px-4 py-3 text-xs text-studio-ink">
              <span className="font-semibold">Connected Channel: </span>
              <span className="text-studio-muted break-all">
                {channelTitle || youtubeChannelUrl}
              </span>
            </div>
          )}

          <p className="text-sm leading-relaxed text-studio-muted">{step.summary}</p>

          <ul className="space-y-2.5">
            {step.highlights.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 rounded-xl border border-studio-border bg-studio-bg/60 px-3.5 py-2.5 text-sm text-studio-ink"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-studio-accent" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {/* Step pills */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {TUTORIAL_STEPS.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  idx === stepIndex
                    ? "bg-studio-accent text-white"
                    : "border border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
                }`}
              >
                {idx + 1}. {item.id === "publishing-kit" ? "AI Kit" : item.id === "shorts-thumbnails" ? "Shorts" : item.id === "automation-byok" ? "Settings" : item.id === "analytics" ? "Analytics" : "Start"}
              </button>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-studio-border bg-studio-bg/60 px-6 py-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleFinish}
              disabled={saving}
              className="text-xs font-medium text-studio-muted transition hover:text-studio-ink disabled:opacity-50"
            >
              {saving ? "Saving..." : "Skip tutorial"}
            </button>
            <Link
              href={step.actionHref}
              onClick={onClose}
              className="text-xs font-semibold text-studio-accent hover:underline"
            >
              {step.actionLabel}
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              disabled={isFirst || saving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-panel px-3 py-2 text-xs font-semibold text-studio-ink transition hover:border-studio-accent/50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>

            {isLast ? (
              <button
                type="button"
                onClick={handleFinish}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Finish & Start Creating"}
                <CheckCircle2 className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setStepIndex((prev) => Math.min(TUTORIAL_STEPS.length - 1, prev + 1))
                }
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
