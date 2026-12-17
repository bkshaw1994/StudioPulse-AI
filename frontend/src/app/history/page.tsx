"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, History, Loader2, RefreshCw } from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import { api } from "@/lib/api";
import { useStudioWorkspace } from "@/store/useStudioWorkspace";
import type { HistoryEventResponse } from "@/types/api";

const EVENT_LABELS: Record<string, string> = {
  "AI:GENERATED": "Generated content with AI",
  "AI:RUN_DELETED": "Deleted generated content",
  "CHANNEL:CONNECTED": "Connected or updated a YouTube channel",
  "PROJECT:CREATED": "Created a project",
  "PROJECT:UPDATED": "Updated project settings",
  "PROJECT:DELETED": "Deleted a project",
  "SETTINGS:API_KEY_SAVED": "Saved a personal Gemini API key",
  "SETTINGS:API_KEY_REMOVED": "Removed a personal Gemini API key",
  "SETTINGS:YOUTUBE_CREDENTIALS_SAVED": "Saved YouTube publishing credentials",
  "SETTINGS:YOUTUBE_DISCONNECTED": "Disconnected YouTube publishing",
  "SETTINGS:YOUTUBE_AUTO_REPLY_ENABLED": "Enabled automatic YouTube comment replies",
  "SETTINGS:YOUTUBE_AUTO_REPLY_DISABLED": "Disabled automatic YouTube comment replies",
  "SHORTS:CREATED": "Created a Short",
  "SHORTS:AUTO_CREATED": "Automatically created a Short",
  "SHORTS:UPDATED": "Updated a Short",
  "SHORTS:CLIP_CREATED": "Created a Short video clip",
  "SHORTS:DELETED": "Deleted a queued Short",
  "SHORTS:PUBLISHED": "Published a Short to YouTube",
  "SHORTS:MARKED_POSTED": "Marked a Short as posted in StudioPulse",
  "THUMBNAIL:ANALYZED": "Analyzed a thumbnail",
  "THUMBNAIL:GENERATED": "Generated a thumbnail",
  "YOUTUBE:VIDEO_UPDATED": "Updated a YouTube video",
  "YOUTUBE:THUMBNAIL_UPLOADED": "Uploaded a YouTube thumbnail",
  "YOUTUBE:REVISION_ROLLED_BACK": "Restored a previous video version",
  "YOUTUBE:COMMENT_AUTO_REPLIED": "Automatically replied to a YouTube comment",
};

function formatEventDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getEventLabel(event: HistoryEventResponse): string {
  return EVENT_LABELS[`${event.category}:${event.action}`] ?? "Completed an application action";
}

export default function HistoryPage() {
  const { user, aiStatus } = useStudioWorkspace();
  const [events, setEvents] = useState<HistoryEventResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents(await api.listHistoryEvents());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load application history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  return (
    <StudioShell
      user={user}
      aiConfigured={aiStatus?.configured}
      pageTitle="History"
      pageSubtitle="A timeline of changes and actions completed in StudioPulse"
      headerActions={
        <button
          type="button"
          onClick={() => void loadHistory()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-medium text-studio-muted transition hover:border-studio-accent/50 hover:text-studio-ink disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Refresh
        </button>
      }
    >
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-6">
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-studio-pulse/30 bg-studio-pulse/10 p-2.5 text-studio-pulse">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-studio-ink">Recent activity</h2>
              <p className="mt-1 text-xs leading-5 text-studio-muted">
                The latest 200 actions are shown. History contains action types and timestamps only;
                it never includes titles, content, identifiers, or credentials.
              </p>
            </div>
          </div>
        </section>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-studio-rose/40 bg-studio-rose/10 p-4 text-sm text-studio-rose">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {loading && events.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-studio-border bg-studio-surface p-12 text-sm text-studio-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading history…
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-studio-border bg-studio-surface/60 p-12 text-center">
            <History className="mx-auto h-8 w-8 text-studio-muted/70" />
            <h2 className="mt-3 text-sm font-semibold text-studio-ink">No activity yet</h2>
            <p className="mt-1 text-xs text-studio-muted">
              Changes you make in StudioPulse will appear here.
            </p>
          </div>
        ) : (
          <ol className="space-y-3">
            {events.map((event) => (
              <li
                key={event.id}
                className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <span className="inline-flex rounded-full border border-studio-accent/30 bg-studio-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-studio-accent">
                      {event.category.replaceAll("_", " ")}
                    </span>
                    <p className="mt-2 text-sm font-medium leading-6 text-studio-ink">
                      {getEventLabel(event)}
                    </p>
                  </div>
                  <time
                    dateTime={event.createdAt}
                    className="shrink-0 text-[11px] text-studio-muted sm:pt-1"
                  >
                    {formatEventDate(event.createdAt)}
                  </time>
                </div>
              </li>
            ))}
          </ol>
        )}
      </main>
    </StudioShell>
  );
}
