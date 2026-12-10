"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Coins,
  Database,
  FileText,
  GitCompare,
  History,
  Image as ImageIcon,
  Loader2,
  Play,
  Trash2,
  Tv,
  Upload,
  Youtube,
  Zap,
} from "lucide-react";
import { ChannelAnalyticsDashboard } from "@/components/ChannelAnalyticsDashboard";
import { ChannelAuditCard } from "@/components/ChannelAuditCard";
import { Navbar } from "@/components/Navbar";
import { StudioOutputCards } from "@/components/StudioOutputCards";
import { VersionDiffDrawer } from "@/components/VersionDiffDrawer";
import { api, getStoredToken } from "@/lib/api";
import {
  AiStatusResponse,
  ChannelSnapshotDto,
  ChannelVideoDto,
  GenerationRunResponse,
  ModifierType,
  ProjectResponse,
  PublishingKitDto,
  SectionType,
  SourceType,
  UserSummary,
} from "@/types/api";

const SAMPLE_GAMING_TRANSCRIPT = `Yo what is up squad! Today we are doing an insane solo-to-Radiant ranked climb after the massive new patch dropped—and they completely reworked the meta loadout.

At 00:00 we jump straight into the patch breakdown and why everyone is sleeping on the buffed burst rifle.
Around 01:45 we load into game one on Ascent where our entire team goes down 3-9 before a wild 1v4 clutch round flips the whole momentum.
At 04:20 we break down the exact crosshair placement, utility timing, and rotation reads that won us four straight overtime rounds.
Finally at 07:10 we review the rank-up match stats and drop the full sensitivity & loadout code in the pinned comment.`;

const STUDIO_TONE_PRESETS = [
  "Hype, Entertaining & Gamer-Native",
  "Chill Gameplay & Commentary",
  "Competitive & Meta Breakdown",
  "Funny Highlights & Banter",
  "Authoritative & Engaging",
];

type PipelineStage = "IDLE" | "STAGE:EXTRACTING" | "STAGE:DRAFTING" | "STAGE:SCORING" | "DONE";

export default function ProjectStudioPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const projectId = params.id;

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [project, setProject] = useState<ProjectResponse | null>(null);
  const [runs, setRuns] = useState<GenerationRunResponse[]>([]);
  const [activeRun, setActiveRun] = useState<GenerationRunResponse | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);

  const [mode, setMode] = useState<SourceType>("TEXT");
  const [rawContent, setRawContent] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [mediaClip, setMediaClip] = useState<File | null>(null);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [thumbPreview, setThumbPreview] = useState<string | null>(null);
  const [titleCandidates, setTitleCandidates] = useState<[string, string, string]>([
    "",
    "",
    "",
  ]);
  const [tone, setTone] = useState("Hype, Entertaining & Gamer-Native");
  const [selectedModel, setSelectedModel] = useState("");

  const [running, setRunning] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>("IDLE");
  const [regeneratingSection, setRegeneratingSection] = useState<SectionType | null>(null);
  const [diffOpen, setDiffOpen] = useState(false);
  const [channelSnapshot, setChannelSnapshot] = useState<ChannelSnapshotDto | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [rightView, setRightView] = useState<"analytics" | "audit" | "kit">("analytics");
  const [error, setError] = useState<string | null>(null);
  const autoAuditTriggeredRef = useRef(false);

  const fetchSnapshot = useCallback(
    async (projId: string, channelInput?: string) => {
      setLoadingSnapshot(true);
      try {
        const snap = await api.getChannelAnalytics(projId, channelInput);
        setChannelSnapshot(snap);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to fetch channel videos");
      } finally {
        setLoadingSnapshot(false);
      }
    },
    []
  );

  const runChannelStream = useCallback(
    async (
      proj: ProjectResponse,
      channelUrlInput: string,
      notesInput: string,
      toneInput: string,
      modelInput: string
    ) => {
      setError(null);
      setRunning(true);
      setPipelineStage("STAGE:EXTRACTING");
      try {
        await api.streamGenerate(
          {
            projectId: proj.id,
            mode: "CHANNEL_AUDIT",
            rawContent: notesInput.trim() || undefined,
            youtubeUrl: channelUrlInput.trim() || undefined,
            tone: toneInput,
            model: modelInput || undefined,
          },
          {
            onStage: (stage) => {
              if (stage === "STAGE:EXTRACTING" || stage === "STAGE:DRAFTING" || stage === "STAGE:SCORING") {
                setPipelineStage(stage);
              }
            },
            onDone: async (run) => {
              setPipelineStage("DONE");
              setActiveRun(run);
              if (run.channelSnapshot) {
                setChannelSnapshot(run.channelSnapshot);
              }
              if (run.channelAudit) {
                setRightView("audit");
              } else if (run.publishingKit) {
                setRightView("kit");
              }
              setRuns(await api.listProjectRuns(proj.id));
            },
            onError: (msg) => {
              setError(msg);
              setPipelineStage("IDLE");
            },
          }
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Channel analysis failed");
        setPipelineStage("IDLE");
      } finally {
        setRunning(false);
      }
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    const [me, proj, runList, ai] = await Promise.all([
      api.me(),
      api.getProject(projectId),
      api.listProjectRuns(projectId),
      api.getAiStatus(),
    ]);
    setUser(me);
    setProject(proj);
    setRuns(runList);
    setActiveRun((prev) =>
      prev ? runList.find((r) => r.id === prev.id) ?? runList[0] ?? null : runList[0] ?? null
    );
    setAiStatus(ai);
    setMode(proj.sourceType);
    setTone(proj.defaultTone);
    if (proj.youtubeUrl) setYoutubeUrl(proj.youtubeUrl);
    setSelectedModel(ai.primaryModel);

    const latestSnapRun = runList.find((r) => r.channelSnapshot != null);
    if (latestSnapRun?.channelSnapshot) {
      setChannelSnapshot(latestSnapRun.channelSnapshot);
    } else if (proj.sourceType === "CHANNEL_AUDIT" && proj.youtubeUrl) {
      void fetchSnapshot(proj.id, proj.youtubeUrl);
    }

    if (runList[0]?.channelAudit) {
      setRightView("analytics");
    } else if (runList[0]?.publishingKit) {
      setRightView("kit");
    } else if (proj.sourceType === "CHANNEL_AUDIT") {
      setRightView("analytics");
    }
    return { proj, runList, ai };
  }, [projectId, fetchSnapshot]);

  useEffect(() => {
    if (!getStoredToken()) {
      router.replace("/login");
      return;
    }
    loadWorkspace()
      .then((res) => {
        const shouldAutoAudit =
          typeof window !== "undefined" &&
          new URLSearchParams(window.location.search).get("autoAudit") === "1";
        if (
          shouldAutoAudit &&
          !autoAuditTriggeredRef.current &&
          res.proj.youtubeUrl &&
          res.runList.length === 0
        ) {
          autoAuditTriggeredRef.current = true;
          setLoading(false);
          void runChannelStream(
            res.proj,
            res.proj.youtubeUrl,
            res.proj.description ?? "",
            res.proj.defaultTone,
            res.ai.primaryModel
          );
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load project studio"))
      .finally(() => setLoading(false));
  }, [router, loadWorkspace, runChannelStream]);

  const handleThumbUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setThumbFile(file);
    if (file) {
      setThumbPreview(URL.createObjectURL(file));
    } else {
      setThumbPreview(null);
    }
  };

  const handleRunStudio = async () => {
    if (!project) return;
    setError(null);
    setRunning(true);

    try {
      if (mode === "THUMBNAIL") {
        if (!thumbFile) {
          throw new Error("Upload a PNG, JPG, or WEBP thumbnail image first.");
        }
        const candidates = titleCandidates.filter((t) => t.trim().length > 0);
        if (candidates.length === 0) {
          throw new Error("Enter at least 1 title candidate to critique alongside your thumbnail.");
        }
        setPipelineStage("STAGE:SCORING");
        const result = await api.critiqueThumbnail({
          projectId: project.id,
          image: thumbFile,
          titleCandidates: candidates,
          tone,
          model: selectedModel || undefined,
        });
        setPipelineStage("DONE");
        setActiveRun(result);
        setRightView("kit");
        setRuns(await api.listProjectRuns(project.id));
        return;
      }

      if (mode === "YOUTUBE_URL" && mediaClip) {
        setPipelineStage("STAGE:EXTRACTING");
        const result = await api.generateWithMedia({
          projectId: project.id,
          youtubeUrl: youtubeUrl.trim() || undefined,
          rawContent: rawContent.trim() || undefined,
          tone,
          model: selectedModel || undefined,
          mediaClip,
        });
        setPipelineStage("DONE");
        setActiveRun(result);
        setRightView("kit");
        setRuns(await api.listProjectRuns(project.id));
        return;
      }

      setPipelineStage("STAGE:EXTRACTING");
      await api.streamGenerate(
        {
          projectId: project.id,
          mode,
          rawContent: rawContent.trim() || undefined,
          youtubeUrl: youtubeUrl.trim() || undefined,
          tone,
          model: selectedModel || undefined,
        },
        {
          onStage: (stage) => {
            if (stage === "STAGE:EXTRACTING" || stage === "STAGE:DRAFTING" || stage === "STAGE:SCORING") {
              setPipelineStage(stage);
            }
          },
          onDone: async (run) => {
            setPipelineStage("DONE");
            setActiveRun(run);
            if (run.channelSnapshot) {
              setChannelSnapshot(run.channelSnapshot);
            }
            if (run.channelAudit) {
              setRightView("audit");
            } else if (run.publishingKit) {
              setRightView("kit");
            }
            setRuns(await api.listProjectRuns(project.id));
          },
          onError: (msg) => {
            setError(msg);
            setPipelineStage("IDLE");
          },
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pipeline execution failed");
      setPipelineStage("IDLE");
    } finally {
      setRunning(false);
    }
  };

  const handleRegenerateSection = async (section: SectionType, modifier: ModifierType) => {
    if (!activeRun) return;
    setError(null);
    setRegeneratingSection(section);
    try {
      const childRun = await api.regenerateSection(activeRun.id, { section, modifier });
      setActiveRun(childRun);
      if (project) {
        setRuns(await api.listProjectRuns(project.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Section regeneration failed");
    } finally {
      setRegeneratingSection(null);
    }
  };

  const handleCherryPick = (
    field: "seoTitles" | "seoDescription" | "chapters" | "shortsClips" | "socialHooks",
    sourceKit: PublishingKitDto
  ) => {
    if (!activeRun || !activeRun.publishingKit) return;
    setActiveRun({
      ...activeRun,
      publishingKit: {
        ...activeRun.publishingKit,
        [field]: sourceKit[field],
      },
    });
  };

  const handleDeleteRun = async (runId: string) => {
    if (!project) return;
    await api.deleteRun(runId);
    const updated = await api.listProjectRuns(project.id);
    setRuns(updated);
    if (activeRun?.id === runId) {
      setActiveRun(updated[0] ?? null);
    }
  };

  const handlePackageVideo = (video: ChannelVideoDto) => {
    setMode("YOUTUBE_URL");
    setYoutubeUrl(video.url);
    setRawContent(video.title + (video.descriptionSnippet ? "\n\n" + video.descriptionSnippet : ""));
    setRightView("kit");
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-studio-bg flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-studio-accent" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-studio-bg text-studio-ink flex flex-col">
      <Navbar user={user} aiConfigured={aiStatus?.configured} />

      <div className="border-b border-studio-border bg-studio-surface/70">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs text-studio-muted hover:text-studio-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Projects
            </Link>
            <div>
              <h1 className="text-base font-bold text-studio-ink">{project?.title}</h1>
              {project?.description && (
                <p className="text-xs text-studio-muted">{project.description}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={runs.length < 1}
            onClick={() => setDiffOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-elevated px-3.5 py-1.5 text-xs font-semibold text-studio-ink hover:border-studio-pulse/60 disabled:opacity-40"
          >
            <GitCompare className="h-3.5 w-3.5 text-studio-pulse" />
            Version Diff ({runs.length})
          </button>
        </div>
      </div>

      {/* Split-Pane Studio */}
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 gap-6 px-4 sm:px-6 py-6 lg:grid-cols-12">
        {/* Left Pane */}
        <div className="lg:col-span-5 space-y-5">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-2xl border border-studio-border bg-studio-surface p-1.5">
            <button
              type="button"
              onClick={() => setMode("TEXT")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                mode === "TEXT"
                  ? "bg-studio-accent text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Transcript
            </button>
            <button
              type="button"
              onClick={() => setMode("CHANNEL_AUDIT")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                mode === "CHANNEL_AUDIT"
                  ? "bg-studio-accent text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
              Channel Audit
            </button>
            <button
              type="button"
              onClick={() => setMode("YOUTUBE_URL")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                mode === "YOUTUBE_URL"
                  ? "bg-studio-accent text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <Youtube className="h-3.5 w-3.5" />
              Video URL
            </button>
            <button
              type="button"
              onClick={() => setMode("THUMBNAIL")}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                mode === "THUMBNAIL"
                  ? "bg-studio-accent text-studio-accent-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Thumb Critic
            </button>
          </div>

          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5 space-y-4">
            {mode === "TEXT" && (
              <>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
                    Raw Transcript or Video Notes
                  </label>
                  <button
                    type="button"
                    onClick={() => setRawContent(SAMPLE_GAMING_TRANSCRIPT)}
                    className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-[11px] text-studio-muted hover:border-studio-accent hover:text-studio-ink"
                  >
                    Load Gaming Sample
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={rawContent}
                  onChange={(e) => setRawContent(e.target.value)}
                  placeholder="Paste your video transcript, timestamps, or rough outline..."
                  className="w-full rounded-xl border border-studio-border bg-studio-bg p-3.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none leading-relaxed"
                />
              </>
            )}

            {mode === "CHANNEL_AUDIT" && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    YouTube Channel URL or @handle *
                  </label>
                  <input
                    type="text"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="https://www.youtube.com/@yourchannel or @yourhandle"
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                  <p className="mt-1.5 text-[11px] text-studio-muted">
                    Fetches your public channel bio + recent 15 videos and suggests title upgrades,
                    comment/interaction hooks, and profile updates.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    Channel Goals / Game Niche Notes (Optional)
                  </label>
                  <textarea
                    rows={4}
                    value={rawContent}
                    onChange={(e) => setRawContent(e.target.value)}
                    placeholder="e.g., Valorant & FPS gaming channel, trying to increase comments, CTR, and Shorts-to-long-form viewers..."
                    className="w-full rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                </div>
              </>
            )}

            {mode === "YOUTUBE_URL" && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    YouTube Video URL *
                  </label>
                  <input
                    type="url"
                    value={youtubeUrl}
                    onChange={(e) => setYoutubeUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    Optional Audio/Video Clip (Gemini Multimodal)
                  </label>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-studio-border bg-studio-bg px-4 py-3 text-xs text-studio-muted hover:border-studio-accent hover:text-studio-ink">
                    <Upload className="h-4 w-4 text-studio-accent" />
                    <span>{mediaClip ? mediaClip.name : "Upload MP3/MP4/WAV clip (optional)"}</span>
                    <input
                      type="file"
                      accept="audio/*,video/*"
                      onChange={(e) => setMediaClip(e.target.files?.[0] ?? null)}
                      className="hidden"
                    />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    Supplementary Notes / Transcript (Optional)
                  </label>
                  <textarea
                    rows={4}
                    value={rawContent}
                    onChange={(e) => setRawContent(e.target.value)}
                    placeholder="Add extra context or timestamps if the video has no captions..."
                    className="w-full rounded-xl border border-studio-border bg-studio-bg p-3 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                </div>
              </>
            )}

            {mode === "THUMBNAIL" && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted mb-1.5">
                    Draft Thumbnail Image (PNG / JPG / WEBP) *
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-studio-border bg-studio-bg p-4 text-xs text-studio-muted hover:border-studio-pulse hover:text-studio-ink">
                    {thumbPreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumbPreview}
                        alt="Thumbnail preview"
                        className="max-h-44 rounded-lg object-contain"
                      />
                    ) : (
                      <>
                        <Upload className="h-6 w-6 text-studio-pulse" />
                        <span>Click to upload draft thumbnail</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleThumbUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-studio-muted">
                    Up to 3 Title Candidates *
                  </label>
                  {titleCandidates.map((val, idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={val}
                      onChange={(e) => {
                        const next: [string, string, string] = [...titleCandidates] as [
                          string,
                          string,
                          string,
                        ];
                        next[idx] = e.target.value;
                        setTitleCandidates(next);
                      }}
                      placeholder={`Title Candidate #${idx + 1}${idx === 0 ? " (required)" : " (optional)"}`}
                      className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                    />
                  ))}
                </div>
              </>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                  Tone
                </label>
                <input
                  type="text"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1">
                  Reasoning Model
                </label>
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="w-full rounded-xl border border-studio-border bg-studio-bg px-3 py-2 text-xs text-studio-ink focus:border-studio-accent focus:outline-none"
                >
                  {(aiStatus?.models ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.tier})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {STUDIO_TONE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTone(preset)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                    tone === preset
                      ? "border-studio-accent bg-studio-accent/15 text-studio-accent"
                      : "border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {error && (
              <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-3.5 py-2.5 text-xs text-studio-rose">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={running}
              onClick={handleRunStudio}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-studio-accent px-4 py-2.5 text-sm font-semibold text-studio-accent-ink shadow-sm hover:opacity-90 disabled:opacity-50"
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Running 3-Step Pipeline...</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {mode === "THUMBNAIL"
                      ? "Run Vision Packaging Critic"
                      : mode === "CHANNEL_AUDIT"
                      ? "Analyze Channel & Boost Engagement"
                      : "Run Extractor → Strategist → Critic"}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Live Pipeline Stepper */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
              Live Pipeline Stepper
            </p>
            <div className="grid grid-cols-3 gap-2">
              <PipelineStep
                label="1. Extracting Facts"
                active={pipelineStage === "STAGE:EXTRACTING"}
                done={
                  pipelineStage === "STAGE:DRAFTING" ||
                  pipelineStage === "STAGE:SCORING" ||
                  pipelineStage === "DONE"
                }
              />
              <PipelineStep
                label="2. Drafting Kit"
                active={pipelineStage === "STAGE:DRAFTING"}
                done={pipelineStage === "STAGE:SCORING" || pipelineStage === "DONE"}
              />
              <PipelineStep
                label="3. Critic Scoring"
                active={pipelineStage === "STAGE:SCORING"}
                done={pipelineStage === "DONE"}
              />
            </div>
          </div>

          {/* Run History */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 space-y-3">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-studio-muted">
              <History className="h-3.5 w-3.5 text-studio-accent" />
              Snapshots ({runs.length})
            </h3>
            {runs.length === 0 ? (
              <p className="text-xs text-studio-muted">No generation snapshots yet.</p>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {runs.map((run) => (
                  <div
                    key={run.id}
                    onClick={() => {
                      setActiveRun(run);
                      if (run.channelSnapshot) setChannelSnapshot(run.channelSnapshot);
                      if (run.channelAudit) setRightView("audit");
                      else if (run.publishingKit) setRightView("kit");
                    }}
                    className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-xs transition ${
                      activeRun?.id === run.id
                        ? "border-studio-accent bg-studio-accent/10"
                        : "border-studio-border bg-studio-bg hover:border-studio-muted/50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-studio-accent">{run.runType}</span>
                        {run.cacheHit && (
                          <span className="rounded bg-studio-emerald/15 px-1.5 py-0.5 text-[10px] text-studio-emerald">
                            CACHE
                          </span>
                        )}
                        {run.parentRunId && (
                          <span className="rounded bg-studio-pulse/15 px-1.5 py-0.5 text-[10px] text-studio-pulse">
                            CHILD
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-studio-muted">
                        {new Date(run.createdAt).toLocaleString()} &bull; {run.totalTokens} tok
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteRun(run.id);
                      }}
                      className="rounded p-1 text-studio-muted opacity-0 group-hover:opacity-100 hover:bg-studio-rose/15 hover:text-studio-rose"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane */}
        <div className="lg:col-span-7 space-y-4">
          {/* Right Pane View Tabs (Analytics & Videos | AI Growth Audit | Publishing Kit) */}
          {(channelSnapshot || loadingSnapshot || activeRun?.channelAudit || activeRun?.publishingKit) && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-studio-border bg-studio-surface p-1 gap-1">
                {(channelSnapshot || loadingSnapshot || mode === "CHANNEL_AUDIT") && (
                  <button
                    type="button"
                    onClick={() => setRightView("analytics")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      rightView === "analytics"
                        ? "bg-studio-accent text-studio-accent-ink"
                        : "text-studio-muted hover:text-studio-ink"
                    }`}
                  >
                    Analytics &amp; Videos{channelSnapshot ? ` (${channelSnapshot.videoCount})` : ""}
                  </button>
                )}
                {activeRun?.channelAudit && (
                  <button
                    type="button"
                    onClick={() => setRightView("audit")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      rightView === "audit"
                        ? "bg-studio-accent text-studio-accent-ink"
                        : "text-studio-muted hover:text-studio-ink"
                    }`}
                  >
                    AI Growth Audit
                  </button>
                )}
                {activeRun?.publishingKit && (
                  <button
                    type="button"
                    onClick={() => setRightView("kit")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      rightView === "kit"
                        ? "bg-studio-accent text-studio-accent-ink"
                        : "text-studio-muted hover:text-studio-ink"
                    }`}
                  >
                    Publishing Kit
                  </button>
                )}
              </div>

              {mode === "CHANNEL_AUDIT" && project && youtubeUrl && !channelSnapshot && !loadingSnapshot && (
                <button
                  type="button"
                  onClick={() => fetchSnapshot(project.id, youtubeUrl)}
                  className="rounded-xl border border-studio-border bg-studio-surface px-3 py-1.5 text-xs font-medium text-studio-ink hover:border-studio-accent"
                >
                  Fetch Video Analytics Only
                </button>
              )}
            </div>
          )}

          {rightView === "analytics" && loadingSnapshot && !channelSnapshot && (
            <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-studio-border bg-studio-surface p-8 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-studio-accent mb-3" />
              <p className="text-sm text-studio-muted">
                Fetching channel metadata, recent video list, and performance graphs...
              </p>
            </div>
          )}

          {rightView === "analytics" && channelSnapshot && (
            <ChannelAnalyticsDashboard
              snapshot={channelSnapshot}
              refreshing={loadingSnapshot}
              onRefresh={() => project && fetchSnapshot(project.id, youtubeUrl || project.youtubeUrl || undefined)}
              onPackageVideo={handlePackageVideo}
            />
          )}

          {rightView !== "analytics" && (!activeRun || (!activeRun.publishingKit && !activeRun.channelAudit)) && (
            <div className="flex min-h-[460px] flex-col items-center justify-center rounded-2xl border border-dashed border-studio-border bg-studio-surface/50 p-8 text-center">
              <Zap className="h-9 w-9 text-studio-accent mb-3" />
              <h2 className="text-lg font-semibold text-studio-ink">Ready to Package Content</h2>
              <p className="mt-1 max-w-md text-sm text-studio-muted">
                Paste a YouTube channel URL in Channel Audit mode for analytics &amp; engagement
                upgrades, or run the 3-step pipeline for Critic-scored titles, chapters, Shorts
                clips, and Vision thumbnail critiques.
              </p>
            </div>
          )}

          {rightView === "analytics" && !channelSnapshot && !loadingSnapshot && !activeRun?.channelAudit && !activeRun?.publishingKit && (
            <div className="flex min-h-[460px] flex-col items-center justify-center rounded-2xl border border-dashed border-studio-border bg-studio-surface/50 p-8 text-center">
              <Zap className="h-9 w-9 text-studio-accent mb-3" />
              <h2 className="text-lg font-semibold text-studio-ink">Ready to Analyze or Package</h2>
              <p className="mt-1 max-w-md text-sm text-studio-muted">
                Paste your YouTube channel URL on the left to load your video analytics graphs and
                AI engagement audit.
              </p>
            </div>
          )}

          {activeRun && (rightView === "audit" || rightView === "kit") && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-studio-border bg-studio-surface px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded bg-studio-bg px-2 py-0.5 font-mono text-studio-ink">
                    {activeRun.modelUsed}
                  </span>
                  <span className="text-studio-muted">
                    {activeRun.totalTokens.toLocaleString()} tok &bull; {activeRun.latencyMs}ms
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-studio-emerald">
                    <Coins className="h-3.5 w-3.5" />
                    ${Number(activeRun.estimatedCostUsd ?? 0).toFixed(6)}
                  </span>
                </div>

                {activeRun.cacheHit && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-studio-emerald/40 bg-studio-emerald/15 px-2.5 py-0.5 text-[11px] font-semibold text-studio-emerald">
                    <Database className="h-3 w-3" />
                    X-Cache: HIT
                  </span>
                )}
              </div>

              {rightView === "audit" && activeRun.channelAudit && (
                <ChannelAuditCard audit={activeRun.channelAudit} />
              )}

              {rightView === "kit" && activeRun.publishingKit && (
                <StudioOutputCards
                  kit={activeRun.publishingKit}
                  regeneratingSection={regeneratingSection}
                  onRegenerateSection={handleRegenerateSection}
                />
              )}
            </>
          )}
        </div>
      </div>

      <VersionDiffDrawer
        open={diffOpen}
        runs={runs}
        activeRun={activeRun}
        onClose={() => setDiffOpen(false)}
        onRestoreRun={(run) => setActiveRun(run)}
        onCherryPickSection={handleCherryPick}
      />
    </div>
  );
}

function PipelineStep({
  label,
  active,
  done,
}: {
  label: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-medium transition ${
        active
          ? "border-studio-pulse bg-studio-pulse/10 text-studio-pulse"
          : done
          ? "border-studio-emerald/40 bg-studio-emerald/10 text-studio-emerald"
          : "border-studio-border bg-studio-bg text-studio-muted"
      }`}
    >
      {active ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : done ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <span className="h-2 w-2 rounded-full bg-studio-muted/50 shrink-0" />
      )}
      <span className="truncate">{label}</span>
    </div>
  );
}
