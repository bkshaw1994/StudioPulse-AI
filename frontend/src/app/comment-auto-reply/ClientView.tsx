"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Save,
  ShieldCheck,
} from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import { DataLoadingSkeleton } from "@/components/StudioLoadingSkeleton";
import { api } from "@/lib/api";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";
import type { YoutubeAutoReplySettingsResponse } from "@/types/api";

function formatCheckedAt(value: string | null): string {
  if (!value) return "Not checked yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not checked yet";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function CommentAutoReplyPage() {
  const { user, aiStatus } = useStudioWorkspace();
  const [settings, setSettings] = useState<YoutubeAutoReplySettingsResponse | null>(null);
  const [instructions, setInstructions] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [youtubeConnected, setYoutubeConnected] = useState<boolean | null>(null);
  const [hasAiKey, setHasAiKey] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [replySettings, youtubeStatus, apiKeyStatus] = await Promise.all([
        api.getYoutubeAutoReplySettings(),
        api.getYoutubePublishStatus(),
        api.getApiKeyStatus(),
      ]);
      setSettings(replySettings);
      setEnabled(replySettings.enabled);
      setInstructions(replySettings.instructions);
      setYoutubeConnected(youtubeStatus.connected);
      setHasAiKey(apiKeyStatus.hasByokKey || apiKeyStatus.serverFallbackAvailable);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load comment auto-reply settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.saveYoutubeAutoReplySettings({ enabled, instructions });
      setSettings(updated);
      setInstructions(updated.instructions);
      setNotice(updated.enabled ? "Automatic replies are enabled." : "Automatic replies are disabled.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save comment auto-reply settings.");
    } finally {
      setSaving(false);
    }
  };

  const canEnable = youtubeConnected === true && hasAiKey === true;

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="Comment Auto-Reply"
      pageSubtitle="Automatically respond to new comments on your public YouTube videos"
    >
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-6">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-studio-rose/40 bg-studio-rose/10 p-4 text-sm text-studio-rose">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        )}
        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-studio-emerald/30 bg-studio-emerald/10 p-4 text-sm text-studio-emerald">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <p>{notice}</p>
          </div>
        )}

        <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-studio-emerald/30 bg-studio-emerald/10 p-2.5 text-studio-emerald">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-studio-ink">AI comment assistant</h2>
              <p className="mt-1 text-xs leading-5 text-studio-muted">
                Checks for new comments every minute and posts a concise reply automatically when enabled.
                Daily reply count is unlimited; YouTube and Gemini API quotas still apply.
              </p>
            </div>
          </div>
        </section>

        {youtubeConnected === false && (
          <div className="rounded-xl border border-studio-amber/40 bg-studio-amber/10 p-4 text-sm text-studio-amber">
            Connect your YouTube account in{" "}
            <Link href="/youtube-publish" className="font-semibold underline underline-offset-2">
              Direct Publish
            </Link>{" "}
            before enabling automatic replies.
          </div>
        )}
        {hasAiKey === false && (
          <div className="rounded-xl border border-studio-amber/40 bg-studio-amber/10 p-4 text-sm text-studio-amber">
            Add a Gemini key or configure a server AI key in{" "}
            <Link href="/settings" className="font-semibold underline underline-offset-2">
              Settings
            </Link>{" "}
            before enabling automatic replies.
          </div>
        )}

        {loading ? (
          <div className="space-y-5">
            <DataLoadingSkeleton variant="cards" count={3} />
            <DataLoadingSkeleton count={2} />
          </div>
        ) : (
          <>
            <form onSubmit={saveSettings} className="space-y-5">
              <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-studio-ink">Automatic posting</h2>
                    <p className="mt-1 text-xs leading-5 text-studio-muted">
                      Replies are posted without manual approval. The feature starts disabled.
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-3">
                    <span className="text-xs font-semibold text-studio-ink">
                      {enabled ? "Enabled" : "Disabled"}
                    </span>
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={saving || (!canEnable && !enabled)}
                      onChange={(event) => setEnabled(event.target.checked)}
                      className="h-5 w-5 accent-emerald-500 disabled:cursor-not-allowed"
                      aria-label="Enable automatic YouTube comment replies"
                    />
                  </label>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-4">
                    <p className="text-[11px] uppercase tracking-wide text-studio-muted">Replies posted</p>
                    <p className="mt-1 text-xl font-bold text-studio-ink">{settings?.totalReplies ?? 0}</p>
                  </div>
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-4">
                    <p className="text-[11px] uppercase tracking-wide text-studio-muted">Posting failures</p>
                    <p className="mt-1 text-xl font-bold text-studio-ink">{settings?.failedReplies ?? 0}</p>
                  </div>
                  <div className="rounded-xl border border-studio-border bg-studio-bg p-4">
                    <p className="text-[11px] uppercase tracking-wide text-studio-muted">Last scan</p>
                    <p className="mt-1 text-sm font-semibold text-studio-ink">
                      {formatCheckedAt(settings?.lastCheckedAt ?? null)}
                    </p>
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
                <label htmlFor="reply-instructions" className="text-sm font-bold text-studio-ink">
                  Reply style
                </label>
                <p className="mt-1 text-xs leading-5 text-studio-muted">
                  Describe the channel voice. Viewer comments are treated as untrusted text; unsafe, abusive,
                  or spam comments may be skipped.
                </p>
                <textarea
                  id="reply-instructions"
                  value={instructions}
                  onChange={(event) => setInstructions(event.target.value)}
                  maxLength={500}
                  rows={4}
                  className="mt-3 w-full resize-y rounded-xl border border-studio-border bg-studio-bg p-3 text-sm text-studio-ink outline-none focus:border-studio-accent"
                  placeholder="Friendly, concise, and professional. Match the channel's voice."
                />
                <p className="mt-1 text-right text-[11px] text-studio-muted">{instructions.length}/500</p>
              </section>

              <section className="rounded-2xl border border-studio-emerald/20 bg-studio-emerald/5 p-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-studio-emerald" />
                  <p className="text-xs leading-5 text-studio-muted">
                    Only new top-level comments on videos confirmed public are considered. Replies from your own
                    channel, older comments, and comments on private or unlisted videos are ignored. StudioPulse
                    stores comment IDs and processing status for duplicate prevention, not comment or reply text.
                  </p>
                </div>
              </section>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving || (enabled && !canEnable)}
                  className="inline-flex items-center gap-2 rounded-xl bg-studio-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {saving ? "Saving…" : "Save settings"}
                </button>
              </div>
            </form>
          </>
        )}
      </main>
    </StudioShell>
  );
}
