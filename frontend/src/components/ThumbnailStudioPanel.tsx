"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Flame,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  TrendingUp,
  Wand2,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import { api } from "@/lib/api";
import {
  ChannelVideoDto,
  GeneratedThumbnailImageResponse,
  ThumbnailConceptDto,
  ThumbnailRecommendationResponse,
} from "@/types/api";

interface ThumbnailStudioPanelProps {
  projectId?: string;
  initialVideo?: ChannelVideoDto | null;
  availableVideos?: ChannelVideoDto[];
  tone?: string;
  selectedModel?: string;
}

export function ThumbnailStudioPanel({
  projectId,
  initialVideo = null,
  availableVideos = [],
  tone,
  selectedModel,
}: ThumbnailStudioPanelProps) {
  const [videoInput, setVideoInput] = useState(initialVideo?.videoId ?? "");
  const [customFocus, setCustomFocus] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [recommendation, setRecommendation] = useState<ThumbnailRecommendationResponse | null>(null);

  // Custom / Concept image generator
  const [generatingIndex, setGeneratingIndex] = useState<number | "custom" | null>(null);
  const [customPrompt, setCustomPrompt] = useState("");
  const [overlayText, setOverlayText] = useState("");
  const [badgeText, setBadgeText] = useState("NEW");
  const [accentColorHex, setAccentColorHex] = useState("#F59E0B");
  const [useVideoFrameRef, setUseVideoFrameRef] = useState(true);
  const [generatedImages, setGeneratedImages] = useState<
    Array<GeneratedThumbnailImageResponse & { label: string }>
  >([]);
  const [pushingThumbIdx, setPushingThumbIdx] = useState<number | null>(null);
  const [thumbPushSuccess, setThumbPushSuccess] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const autoLoadedVideoRef = useRef<string | null>(null);
  const appliedInitialVideoIdRef = useRef<string | null>(null);
  const recommendationRequestIdRef = useRef(0);

  const activeVideoId = useMemo(() => extractVideoId(videoInput), [videoInput]);
  const selectedVideoMeta = useMemo(
    () =>
      initialVideo && initialVideo.videoId === activeVideoId
        ? initialVideo
        : availableVideos.find((v) => v.videoId === activeVideoId) ?? null,
    [initialVideo, availableVideos, activeVideoId]
  );

  const resetVideoResults = useCallback(() => {
    recommendationRequestIdRef.current += 1;
    setAnalyzing(false);
    setRecommendation(null);
    setGeneratedImages([]);
    setThumbPushSuccess(null);
    setError(null);
  }, []);

  const handleVideoChange = useCallback(
    (nextVideoInput: string) => {
      if (extractVideoId(nextVideoInput) !== activeVideoId) {
        resetVideoResults();
      }
      setVideoInput(nextVideoInput);
    },
    [activeVideoId, resetVideoResults]
  );

  const runRecommendation = useCallback(
    async (vidId: string, focusText = "") => {
      if (!vidId) return;
      const requestId = ++recommendationRequestIdRef.current;
      setError(null);
      setAnalyzing(true);
      try {
        const res = await api.recommendThumbnails({
          projectId,
          videoId: vidId,
          customFocus: focusText.trim() || undefined,
          tone,
          model: selectedModel || undefined,
          videoContext: selectedVideoMeta
            ? {
                title: selectedVideoMeta.title,
                views: selectedVideoMeta.views,
                descriptionSnippet: selectedVideoMeta.descriptionSnippet?.slice(0, 2000) ?? "",
                shortVideo: selectedVideoMeta.shortVideo,
              }
            : undefined,
        });
        if (recommendationRequestIdRef.current !== requestId) return;
        setRecommendation(res);
        if (res.concepts && res.concepts.length > 0) {
          const first = res.concepts[0];
          setCustomPrompt(first.imagePrompt);
          setOverlayText(first.overlayText);
          setBadgeText(first.badgeText || "NEW");
          setAccentColorHex(first.accentColorHex || "#F59E0B");
        }
      } catch (err) {
        if (recommendationRequestIdRef.current === requestId) {
          setError(err instanceof Error ? err.message : "Failed to analyze thumbnail recommendations");
        }
      } finally {
        if (recommendationRequestIdRef.current === requestId) {
          setAnalyzing(false);
        }
      }
    },
    [projectId, tone, selectedModel, selectedVideoMeta]
  );

  useEffect(() => {
    const incomingVideoId = initialVideo?.videoId ?? null;
    if (incomingVideoId && incomingVideoId !== appliedInitialVideoIdRef.current) {
      appliedInitialVideoIdRef.current = incomingVideoId;
      if (incomingVideoId !== activeVideoId) {
        resetVideoResults();
        setVideoInput(incomingVideoId);
      }
    }
  }, [initialVideo?.videoId, activeVideoId, resetVideoResults]);

  useEffect(() => {
    if (activeVideoId && autoLoadedVideoRef.current !== activeVideoId) {
      autoLoadedVideoRef.current = activeVideoId;
      void runRecommendation(activeVideoId, "");
    }
  }, [activeVideoId, runRecommendation]);

  const handleGenerateConcept = async (concept: ThumbnailConceptDto, idx: number) => {
    if (!activeVideoId) return;
    setError(null);
    setGeneratingIndex(idx);
    setCustomPrompt(concept.imagePrompt);
    setOverlayText(concept.overlayText);
    setBadgeText(concept.badgeText);
    setAccentColorHex(concept.accentColorHex || "#F59E0B");

    try {
      const img = await api.generateThumbnailImage({
        videoId: activeVideoId,
        videoTitle: recommendation?.videoTitle ?? selectedVideoMeta?.title,
        prompt: concept.imagePrompt,
        overlayText: concept.overlayText,
        badgeText: concept.badgeText,
        accentColorHex: concept.accentColorHex || "#F59E0B",
        useCurrentThumbnailReference: useVideoFrameRef,
      });
      setGeneratedImages((prev) => [{ ...img, label: concept.conceptName }, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate thumbnail image");
    } finally {
      setGeneratingIndex(null);
    }
  };

  const handleGenerateCustom = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeVideoId || !customPrompt.trim()) return;
    setError(null);
    setGeneratingIndex("custom");
    try {
      const img = await api.generateThumbnailImage({
        videoId: activeVideoId,
        videoTitle: recommendation?.videoTitle ?? selectedVideoMeta?.title,
        prompt: customPrompt.trim(),
        overlayText: overlayText.trim() || undefined,
        badgeText: badgeText.trim() || undefined,
        accentColorHex: accentColorHex.trim() || "#F59E0B",
        useCurrentThumbnailReference: useVideoFrameRef,
      });
      setGeneratedImages((prev) => [
        { ...img, label: overlayText.trim() || "Custom Thumbnail Concept" },
        ...prev,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate custom thumbnail");
    } finally {
      setGeneratingIndex(null);
    }
  };

  const downloadImage = (dataUrl: string, filename: string) => {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    a.click();
  };

  const handlePushThumbnailToYoutube = async (
    img: GeneratedThumbnailImageResponse,
    idx: number
  ) => {
    setError(null);
    setThumbPushSuccess(null);
    setPushingThumbIdx(idx);
    try {
      const res = await api.uploadYoutubeThumbnail(img.videoId, img.imageDataUrl);
      setThumbPushSuccess(
        `Thumbnail pushed live to YouTube video ${res.videoId} (Beta revision saved).`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to push thumbnail to YouTube. Connect YouTube OAuth in the Direct Publish (Beta) tab first."
      );
    } finally {
      setPushingThumbIdx(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Feature Header & Selector */}
      <section className="rounded-2xl border border-studio-pulse/35 bg-studio-surface p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-studio-pulse/15 border border-studio-pulse/35">
              <ImageIcon className="h-5 w-5 text-studio-pulse" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-studio-ink">
                  AI Thumbnail Recommender &amp; Generator
                </h2>
                <span className="rounded-full border border-studio-pulse/40 bg-studio-pulse/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-studio-pulse">
                  SEPARATE THUMBNAIL STUDIO
                </span>
              </div>
              <p className="text-xs text-studio-muted mt-0.5">
                Audits the video&apos;s current thumbnail for CTR, flags redundant title text, recommends visual upgrades to increase clicks &amp; engagement, and generates 16:9 thumbnails.
              </p>
            </div>
          </div>

          {activeVideoId && (
            <button
              type="button"
              disabled={analyzing}
              onClick={() => runRecommendation(activeVideoId, customFocus)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Auditing Thumbnail...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Re-Analyze &amp; Recommend</span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {availableVideos.length > 0 && (
            <div>
              <label htmlFor="thumbnail-video-picker" className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                Choose or Change Video
              </label>
              <select
                id="thumbnail-video-picker"
                value={activeVideoId}
                disabled={generatingIndex !== null}
                onChange={(e) => handleVideoChange(e.target.value)}
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none disabled:opacity-60"
              >
                <option value="">-- Choose a video --</option>
                {availableVideos.map((v) => (
                  <option key={v.videoId} value={v.videoId}>
                    {v.title} ({v.views.toLocaleString()} views)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="thumbnail-video-input" className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
              Or Paste Video URL / ID
            </label>
            <input
              id="thumbnail-video-input"
              type="text"
              value={videoInput}
              disabled={generatingIndex !== null}
              onChange={(e) => handleVideoChange(e.target.value)}
              placeholder="LvK_GMColPE or https://youtube.com/watch?v=..."
              className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs font-mono text-studio-ink focus:border-studio-accent focus:outline-none disabled:opacity-60"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={customFocus}
            onChange={(e) => setCustomFocus(e.target.value)}
            placeholder="Optional direction (e.g. 'highlight boss attack, neon contrast, surprised expression')..."
            className="flex-1 rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
          />
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
          {error}
        </div>
      )}

      {analyzing && !recommendation && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-studio-border bg-studio-surface p-10 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-studio-pulse mb-3" />
          <p className="text-sm font-medium text-studio-ink">
            Analyzing current video thumbnail with Gemini Vision...
          </p>
          <p className="text-xs text-studio-muted mt-1">
            Scoring mobile legibility, focal contrast, curiosity gap, and drafting 4 click-boosting concepts.
          </p>
        </div>
      )}

      {/* Recommended Updates & Scores */}
      {recommendation && (
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-studio-ink">
              Recommended Thumbnail Changes to Update This Video
            </h3>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono text-studio-muted">
                {recommendation.modelUsed} &bull; {recommendation.latencyMs}ms
              </span>
              <span className="rounded-full border border-studio-pulse/40 bg-studio-pulse/15 px-3 py-0.5 font-mono text-xs font-bold text-studio-pulse">
                Current CTR Score: {recommendation.overallScore}/100
              </span>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-12 items-start">
            {/* Current Video Thumbnail */}
            <div className="lg:col-span-5 space-y-3">
              <div className="overflow-hidden rounded-xl border border-studio-border bg-studio-bg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={recommendation.currentThumbnailUrl}
                  alt={recommendation.videoTitle}
                  className="aspect-video w-full object-cover"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <ScoreTile label="Mobile Legibility" score={recommendation.mobileLegibilityScore} />
                <ScoreTile label="Visual Cleanliness" score={recommendation.visualClutterScore} />
                <ScoreTile label="Focal Contrast" score={recommendation.focalContrastScore} />
                <ScoreTile label="Curiosity Gap" score={recommendation.curiosityGapScore} />
              </div>
            </div>

            {/* Concrete Visual Updates & Engagement Triggers */}
            <div className="lg:col-span-7 space-y-4">
              <p className="text-xs leading-relaxed text-studio-ink/90 rounded-xl border border-studio-border bg-studio-bg p-3.5">
                {recommendation.summary}
              </p>

              {recommendation.redundantTextWarnings.length > 0 && (
                <div className="rounded-xl border border-studio-amber/40 bg-studio-amber/10 p-3.5 space-y-1.5">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-amber">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Redundant Text &amp; Packaging Warnings
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-studio-ink/90">
                    {recommendation.redundantTextWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-studio-emerald/35 bg-studio-emerald/5 p-3.5 space-y-2">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-emerald">
                    <Sparkles className="h-3.5 w-3.5" />
                    What to Update on Thumbnail
                  </p>
                  <ul className="list-disc pl-4 space-y-1.5 text-xs text-studio-ink/90">
                    {recommendation.updateRecommendations.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-studio-pulse/35 bg-studio-pulse/5 p-3.5 space-y-2">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-studio-pulse">
                    <TrendingUp className="h-3.5 w-3.5" />
                    Engagement &amp; Click Triggers
                  </p>
                  <ul className="list-disc pl-4 space-y-1.5 text-xs text-studio-ink/90">
                    {recommendation.engagementBoosters.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 4 Recommended Concepts + One-Click Thumbnail Generator */}
      {recommendation && recommendation.concepts.length > 0 && (
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-studio-ink flex items-center gap-2">
              <Flame className="h-4 w-4 text-studio-amber" />
              Recommended High-Engagement Thumbnail Concepts ({recommendation.concepts.length})
            </h3>
            <p className="text-xs text-studio-muted">
              Click Generate 16:9 Thumbnail on any concept to produce a downloadable 1280&times;720 thumbnail tailored to this video.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {recommendation.concepts.map((concept, idx) => {
              const accent = concept.accentColorHex || "#F59E0B";
              const isGenerating = generatingIndex === idx;
              return (
                <div
                  key={`${concept.conceptName}-${idx}`}
                  className="flex flex-col justify-between rounded-2xl border border-studio-border bg-studio-bg p-4 space-y-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-studio-muted">
                          Concept #{idx + 1}
                        </span>
                        <h4 className="text-sm font-bold text-studio-ink">{concept.conceptName}</h4>
                      </div>
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase text-black"
                        style={{ backgroundColor: accent }}
                      >
                        {concept.badgeText || "CTR HOOK"}
                      </span>
                    </div>

                    <div className="rounded-xl border border-studio-border bg-studio-surface p-3 space-y-1">
                      <p className="text-[10px] uppercase tracking-wider text-studio-muted">
                        Suggested Thumbnail Text (2&ndash;4 words max)
                      </p>
                      <p className="text-base font-extrabold tracking-tight text-studio-ink">
                        &ldquo;{concept.overlayText}&rdquo;
                      </p>
                    </div>

                    <p className="text-xs text-studio-ink/90">
                      <strong className="text-studio-pulse">Subject &amp; Framing:</strong>{" "}
                      {concept.focalSubject} &mdash; {concept.compositionGuide}
                    </p>

                    <p className="text-xs text-studio-emerald">
                      <strong>Why it gets more engagement:</strong> {concept.engagementRationale}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-studio-muted">
                      <span
                        className="inline-block h-3 w-3 rounded-full border border-white/30"
                        style={{ backgroundColor: accent }}
                      />
                      <span className="font-mono">{concept.colorPaletteHex}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-studio-border pt-3">
                    <CopyButton text={concept.imagePrompt} label="Copy Prompt" />
                    <button
                      type="button"
                      disabled={generatingIndex !== null}
                      onClick={() => handleGenerateConcept(concept, idx)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-3.5 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Generating 16:9...</span>
                        </>
                      ) : (
                        <>
                          <Wand2 className="h-3.5 w-3.5" />
                          <span>Generate 16:9 Thumbnail</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Custom Thumbnail Generator Form */}
      {activeVideoId && (
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
          <h3 className="text-sm font-bold text-studio-ink">
            Custom AI Thumbnail Generator (1280&times;720)
          </h3>

          <form onSubmit={handleGenerateCustom} className="space-y-3">
            <textarea
              rows={3}
              required
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="Describe the 16:9 scene (e.g. 'Close-up gaming hero facing giant glowing boss, dramatic cyan and orange rim lighting, clean dark left side for bold text')..."
              className="w-full rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                  Overlay Hook Text (2&ndash;4 Words)
                </label>
                <input
                  type="text"
                  maxLength={48}
                  value={overlayText}
                  onChange={(e) => setOverlayText(e.target.value)}
                  placeholder="IMPOSSIBLE CLUTCH"
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                  Corner Badge
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={badgeText}
                  onChange={(e) => setBadgeText(e.target.value)}
                  placeholder="BOSS FIGHT"
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                  Accent Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={accentColorHex}
                    onChange={(e) => setAccentColorHex(e.target.value)}
                    className="h-9 w-11 cursor-pointer rounded-lg border border-studio-border bg-studio-bg p-0.5"
                  />
                  <input
                    type="text"
                    value={accentColorHex}
                    onChange={(e) => setAccentColorHex(e.target.value)}
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-2.5 py-2 text-xs font-mono text-studio-ink"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-studio-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={useVideoFrameRef}
                  onChange={(e) => setUseVideoFrameRef(e.target.checked)}
                  className="h-4 w-4 accent-amber-500"
                />
                <span>Use current video frame as visual reference</span>
              </label>

              <button
                type="submit"
                disabled={generatingIndex !== null || !customPrompt.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-studio-pulse px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-50"
              >
                {generatingIndex === "custom" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Generating Custom Thumbnail...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Generate Custom 16:9 Thumbnail</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      {thumbPushSuccess && (
        <div className="rounded-xl border border-studio-emerald/40 bg-studio-emerald/10 px-4 py-3 text-xs text-studio-emerald flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{thumbPushSuccess}</span>
        </div>
      )}

      {/* Generated Thumbnail Gallery */}
      {generatedImages.length > 0 && (
        <section className="rounded-2xl border border-studio-emerald/35 bg-studio-surface p-5 space-y-4">
          <h3 className="text-sm font-bold text-studio-ink">
            Generated Thumbnails Ready to Download ({generatedImages.length})
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            {generatedImages.map((img, idx) => (
              <div
                key={`${img.videoId}-${idx}`}
                className="overflow-hidden rounded-2xl border border-studio-border bg-studio-bg"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.imageDataUrl}
                  alt={img.label}
                  className="aspect-video w-full object-cover"
                />
                <div className="p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-studio-ink truncate">{img.label}</span>
                    <span className="rounded-full border border-studio-emerald/40 bg-studio-emerald/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-studio-emerald">
                      {img.width}&times;{img.height} &bull; {img.generatorEngine}
                    </span>
                  </div>
                  <p className="text-[11px] text-studio-muted leading-relaxed">{img.note}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => downloadImage(img.imageDataUrl, `thumbnail-${img.videoId}-${idx + 1}.png`)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-studio-accent px-3 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download 1280&times;720 PNG
                    </button>
                    <button
                      type="button"
                      disabled={pushingThumbIdx !== null}
                      onClick={() => handlePushThumbnailToYoutube(img, idx)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-studio-amber/40 bg-studio-amber/15 px-3 py-2 text-xs font-semibold text-studio-amber hover:bg-studio-amber/25 disabled:opacity-50"
                    >
                      {pushingThumbIdx === idx ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Pushing...</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          <span>Push to YouTube (Beta)</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ScoreTile({ label, score }: { label: string; score: number }) {
  return (
    <div className="rounded-xl border border-studio-border bg-studio-bg p-2.5">
      <p className="text-[10px] text-studio-muted">{label}</p>
      <p className="mt-0.5 font-mono text-sm font-bold text-studio-ink">{score}/100</p>
    </div>
  );
}

function extractVideoId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^[A-Za-z0-9_-]{6,15}$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,15})/
  );
  return match?.[1] ?? "";
}
