"use client";

import { useState } from "react";
import { Loader2, Sparkles, Scissors, AlertCircle } from "lucide-react";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").replace(/\/+$/, "");

interface ClipSuggestion {
  startTime: string;
  endTime: string;
  hookTitle: string;
  caption: string;
  hashtags: string[];
  viralityScore: number;
}

interface GeneratedShort {
  shortId: string;
  clipPath: string;
  clipUrl: string;
  hookTitle: string;
  clipTimeRange: string;
}

export function AiAutoShortsPanel() {
  const [videoUrl, setVideoUrl] = useState("");
  const [topicContext, setTopicContext] = useState("");
  const [transcript, setTranscript] = useState("");
  const [loading, setLoading] = useState(false);
  const [renderingIndex, setRenderingIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clips, setClips] = useState<ClipSuggestion[]>([]);
  const [generated, setGenerated] = useState<GeneratedShort | null>(null);

  const handleFindMoments = async () => {
    setError(null);
    setGenerated(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/ai/suggest-clips`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ videoUrl, transcript, topicContext }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || data.message || "Failed to analyze video with Gemini AI.");
      }
      setClips(data.clips || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to find viral moments.");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateShort = async (clip: ClipSuggestion, idx: number) => {
    setError(null);
    setRenderingIndex(idx);
    try {
      const res = await fetch(`${API_BASE_URL}/api/ai/generate-short`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          videoUrl,
          startTime: clip.startTime,
          endTime: clip.endTime,
          hookTitle: clip.hookTitle,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || data.message || "Failed to render 9:16 Short.");
      }
      setGenerated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to render 9:16 Short.");
    } finally {
      setRenderingIndex(null);
    }
  };

  return (
    <section className="rounded-2xl border border-studio-border bg-studio-surface p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-studio-ink inline-flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-studio-accent" />
            AI Auto-Shorts (Gemini)
          </h2>
          <p className="text-xs text-studio-muted">
            Paste a YouTube gameplay URL and optional transcript/quest context to find viral Shorts moments.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <input
          type="text"
          value={videoUrl}
          onChange={(e) => setVideoUrl(e.target.value)}
          placeholder="YouTube Video URL (e.g. https://www.youtube.com/watch?v=...)"
          className="rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink focus:outline-none focus:border-studio-accent"
        />
        <input
          type="text"
          value={topicContext}
          onChange={(e) => setTopicContext(e.target.value)}
          placeholder="Quest / Topic context (optional)"
          className="rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink focus:outline-none focus:border-studio-accent"
        />
      </div>

      <textarea
        rows={3}
        value={transcript}
        onChange={(e) => setTranscript(e.target.value)}
        placeholder="Paste video transcript or chapter summary (optional)..."
        className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink focus:outline-none focus:border-studio-accent"
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleFindMoments()}
          className="inline-flex items-center gap-2 rounded-full bg-studio-accent px-5 py-2.5 text-sm font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {loading ? "Analyzing with Gemini..." : "Find Viral Moments (Gemini AI)"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {clips.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {clips.map((clip, idx) => (
            <div key={`${clip.startTime}-${idx}`} className="rounded-xl border border-studio-border bg-studio-bg p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-studio-accent">{clip.startTime} – {clip.endTime}</span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                    Score {clip.viralityScore}/100
                  </span>
                </div>
                <h3 className="font-semibold text-sm text-studio-ink">{clip.hookTitle}</h3>
                <p className="text-xs text-studio-muted">{clip.caption}</p>
                <div className="flex flex-wrap gap-1">
                  {clip.hashtags?.map((tag) => (
                    <span key={tag} className="text-[11px] text-studio-accent/90">
                      {tag.startsWith("#") ? tag : `#${tag}`}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                disabled={renderingIndex === idx}
                onClick={() => void handleCreateShort(clip, idx)}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-studio-accent/40 bg-studio-accent/15 px-4 py-2 text-xs font-semibold text-studio-ink hover:bg-studio-accent/25 disabled:opacity-50"
              >
                {renderingIndex === idx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scissors className="h-3.5 w-3.5" />}
                {renderingIndex === idx ? "Rendering 9:16..." : "Create 9:16 Short"}
              </button>
            </div>
          ))}
        </div>
      )}

      {generated && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-3">
          <div className="text-xs font-semibold text-emerald-300">
            Rendered 9:16 Short: {generated.hookTitle} ({generated.clipTimeRange})
          </div>
          <video
            src={`${API_BASE_URL}${generated.clipUrl}`}
            controls
            className="max-h-96 rounded-lg border border-studio-border"
          />
        </div>
      )}
    </section>
  );
}
