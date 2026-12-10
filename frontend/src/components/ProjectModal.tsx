"use client";

import { FormEvent, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, X } from "lucide-react";
import { ProjectResponse, SourceType } from "@/types/api";

interface ProjectModalProps {
  open: boolean;
  editingProject: ProjectResponse | null;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    description?: string;
    sourceType: SourceType;
    youtubeUrl?: string;
    defaultTone: string;
    defaultAudience: string;
  }) => Promise<void>;
}

const TONE_PRESETS = [
  "Hype, Entertaining & Gamer-Native",
  "Chill Gameplay & Commentary",
  "Competitive & Meta Breakdown",
  "Funny Highlights & Banter",
  "Authoritative & Engaging",
];

export function deriveChannelProjectTitle(rawInput: string): string {
  const trimmed = rawInput.trim();
  const handleMatch = trimmed.match(/(@[A-Za-z0-9_.-]+)/);
  if (handleMatch) {
    return `${handleMatch[1]} Channel Growth`;
  }
  const channelMatch = trimmed.match(/youtube\.com\/(?:channel|c|user)\/([A-Za-z0-9_.-]+)/i);
  if (channelMatch) {
    return `${channelMatch[1]} Channel Growth`;
  }
  return "YouTube Channel Growth";
}

export function ProjectModal({
  open,
  editingProject,
  onClose,
  onSubmit,
}: ProjectModalProps) {
  const [sourceType, setSourceType] = useState<SourceType>("CHANNEL_AUDIT");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [defaultTone, setDefaultTone] = useState("Hype, Entertaining & Gamer-Native");
  const [defaultAudience, setDefaultAudience] = useState("Gamers & Streaming Community");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSourceType(editingProject?.sourceType ?? "CHANNEL_AUDIT");
      setYoutubeUrl(editingProject?.youtubeUrl ?? "");
      setTitle(editingProject?.title ?? "");
      setDescription(editingProject?.description ?? "");
      setDefaultTone(editingProject?.defaultTone ?? "Hype, Entertaining & Gamer-Native");
      setDefaultAudience(editingProject?.defaultAudience ?? "Gamers & Streaming Community");
      setShowAdvanced(Boolean(editingProject));
      setError(null);
    }
  }, [open, editingProject]);

  if (!open) return null;

  const isChannelMode = sourceType === "CHANNEL_AUDIT";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if ((isChannelMode || sourceType === "YOUTUBE_URL") && !youtubeUrl.trim()) {
      setError(
        isChannelMode
          ? "Please paste your YouTube channel URL or @handle."
          : "Please paste a YouTube video URL."
      );
      return;
    }

    const resolvedTitle =
      title.trim().length >= 2
        ? title.trim()
        : isChannelMode
        ? deriveChannelProjectTitle(youtubeUrl)
        : "Untitled Creator Project";

    setSaving(true);
    try {
      await onSubmit({
        title: resolvedTitle,
        description: description.trim() || undefined,
        sourceType,
        youtubeUrl: youtubeUrl.trim() || undefined,
        defaultTone,
        defaultAudience,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-studio-border bg-studio-surface p-6 shadow-xl">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="text-lg font-semibold text-studio-ink">
              {editingProject ? "Edit Project" : "New Channel / Packaging Project"}
            </h3>
            <p className="text-xs text-studio-muted mt-0.5">
              {isChannelMode
                ? "Only your YouTube channel URL or @handle is required to fetch details."
                : "Enter only the required details for your selected mode."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-elevated hover:text-studio-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-3.5 py-2.5 text-xs text-studio-rose">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5">
              What do you want to do?
            </label>
            <select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as SourceType)}
              className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2.5 text-sm text-studio-ink focus:border-studio-accent focus:outline-none"
            >
              <option value="CHANNEL_AUDIT">Grow My YouTube Channel (Channel Audit)</option>
              <option value="TEXT">Package From Transcript / Notes</option>
              <option value="YOUTUBE_URL">Package From YouTube Video URL</option>
              <option value="THUMBNAIL">Critique Thumbnail &amp; Titles</option>
            </select>
          </div>

          {(isChannelMode || sourceType === "YOUTUBE_URL") && (
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5">
                {isChannelMode ? "YouTube Channel URL or @handle *" : "YouTube Video URL *"}
              </label>
              <input
                type="text"
                required
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder={
                  isChannelMode
                    ? "https://www.youtube.com/@yourchannel or @yourhandle"
                    : "https://www.youtube.com/watch?v=..."
                }
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
              />
            </div>
          )}

          {!isChannelMode && (
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5">
                Project Title *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Ranked Highlights Episode 12"
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-studio-muted hover:text-studio-ink"
          >
            {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>{showAdvanced ? "Hide optional settings" : "Optional settings (custom name, tone, audience)"}</span>
          </button>

          {showAdvanced && (
            <div className="space-y-4 rounded-xl border border-studio-border bg-studio-bg/50 p-4">
              {isChannelMode && (
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5">
                    Custom Project Title (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Auto-named from your @handle if left blank"
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5">
                  Notes / Niche (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional channel focus or goals..."
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5">
                  Default Tone
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={defaultTone}
                  onChange={(e) => setDefaultTone(e.target.value)}
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-sm text-studio-ink focus:border-studio-accent focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {TONE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDefaultTone(preset)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                        defaultTone === preset
                          ? "border-studio-accent bg-studio-accent/15 text-studio-accent"
                          : "border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5">
                  Target Audience
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={defaultAudience}
                  onChange={(e) => setDefaultAudience(e.target.value)}
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-sm text-studio-ink focus:border-studio-accent focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-studio-border px-4 py-2 text-sm font-medium text-studio-muted hover:bg-studio-elevated hover:text-studio-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-studio-accent px-4 py-2 text-sm font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{editingProject ? "Save Changes" : "Create & Open"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
