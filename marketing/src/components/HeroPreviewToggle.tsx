"use client";

import { useState } from "react";

interface PreviewState {
  metricA: string;
  metricASub: string;
  metricAClass: string;
  metricB: string;
  metricBSub: string;
  metricBClass: string;
  r1: string;
  r1Tag: string;
  r1Cls: string;
  r2: string;
  r2Tag: string;
  r2Cls: string;
  r3: string;
  r3Tag: string;
  r3Cls: string;
}

const COMPARE_STATES: Record<"after" | "before", PreviewState> = {
  after: {
    metricA: "4,820 views",
    metricASub: "Long-Form <=60ch Crisp",
    metricAClass: "metric-sub",
    metricB: "18,450 views",
    metricBSub: "Shorts Hook <=50ch",
    metricBClass: "metric-sub",
    r1: "1. Extractor -> 00:00 Chapters & Key Facts",
    r1Tag: "READY",
    r1Cls: "pill-tag",
    r2: "2. Strategist -> Ranked SEO & Shorts Clips",
    r2Tag: "VALIDATED",
    r2Cls: "pill-tag emerald",
    r3: "3. Critic -> Next Best Upload: Fri 6:00 PM",
    r3Tag: "94 / 100",
    r3Cls: "pill-tag emerald",
  },
  before: {
    metricA: "1,190 views",
    metricASub: "72ch Title Clipped on Mobile",
    metricAClass: "metric-sub rose",
    metricB: "Mixed Avg",
    metricBSub: "Shorts Flagged by Long SEO Rules",
    metricBClass: "metric-sub rose",
    r1: "1. Description -> No 00:00 Chapters",
    r1Tag: "MISSING",
    r1Cls: "pill-tag rose",
    r2: "2. Thumbnail -> Text Duplicates Video Title",
    r2Tag: "CLUTTER",
    r2Cls: "pill-tag rose",
    r3: "3. Publish Time -> Guessed Random Hour",
    r3Tag: "42 / 100",
    r3Cls: "pill-tag rose",
  },
};

export function HeroPreviewToggle() {
  const [mode, setMode] = useState<"after" | "before">("after");
  const s = COMPARE_STATES[mode];

  return (
    <aside className="studio-preview" aria-label="Interactive Before vs After StudioPulse Preview">
      <div className="preview-topbar">
        <div className="dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="compare-toggle" role="group" aria-label="Toggle before and after preview">
          <button
            type="button"
            className={`compare-btn${mode === "after" ? " active" : ""}`}
            aria-pressed={mode === "after"}
            onClick={() => setMode("after")}
          >
            After StudioPulse
          </button>
          <button
            type="button"
            className={`compare-btn${mode === "before" ? " active" : ""}`}
            aria-pressed={mode === "before"}
            onClick={() => setMode("before")}
          >
            Raw Upload
          </button>
        </div>
      </div>

      <div className="preview-metrics">
        <div className="metric-box">
          <div className="metric-label">Long-Form Benchmark</div>
          <div id="hero-metric-a" className="metric-val">{s.metricA}</div>
          <div id="hero-metric-a-sub" className={s.metricAClass}>{s.metricASub}</div>
        </div>
        <div className="metric-box">
          <div className="metric-label">Shorts (&lt;60s) Benchmark</div>
          <div id="hero-metric-b" className="metric-val">{s.metricB}</div>
          <div id="hero-metric-b-sub" className={s.metricBClass}>{s.metricBSub}</div>
        </div>
      </div>

      <div className="pipeline-list">
        <div className="pipeline-row">
          <span id="hero-row-1">{s.r1}</span>
          <span id="hero-row-1-tag" className={s.r1Cls}>{s.r1Tag}</span>
        </div>
        <div className="pipeline-row">
          <span id="hero-row-2">{s.r2}</span>
          <span id="hero-row-2-tag" className={s.r2Cls}>{s.r2Tag}</span>
        </div>
        <div className="pipeline-row">
          <span id="hero-row-3">{s.r3}</span>
          <span id="hero-row-3-tag" className={s.r3Cls}>{s.r3Tag}</span>
        </div>
      </div>
    </aside>
  );
}
