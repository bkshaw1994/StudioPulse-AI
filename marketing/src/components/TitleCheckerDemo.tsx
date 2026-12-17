"use client";

import { useState } from "react";

interface TitleCheckerDemoProps {
  appBaseUrl: string;
}

export function TitleCheckerDemo({ appBaseUrl }: Readonly<TitleCheckerDemoProps>) {
  const [format, setFormat] = useState<"long" | "short">("long");
  const [titleText, setTitleText] = useState(
    "Solo to Radiant After Patch 9.11 — Why Everyone Switched Loadouts"
  );

  const isShort = format === "short";
  const limit = isShort ? 50 : 60;
  const len = titleText.length;
  const pct = Math.min(100, Math.round((len / limit) * 100));
  const over = len > limit;

  let statusMessage = "Type a title to test mobile feed cutoff.";
  if (len > 0) {
    statusMessage = over
      ? `Clipped on ${isShort ? "Shorts vertical player" : "mobile feed"} by ${len - limit} chars.`
      : `Crisp ${isShort ? "Shorts hook" : "mobile title"} — zero truncation.`;
  }

  let previewTitle = "Your mobile feed preview appears here";
  if (len > 0) {
    previewTitle = over ? `${titleText.slice(0, limit)}...` : titleText;
  }

  return (
    <div className="tester-box">
      <div className="tester-controls">
        <span className="section-kicker">Interactive Preview</span>
        <h2>Test Mobile Feed Title Cutoff Live</h2>
        <p className="section-sub">
          Shorts clip hooks much earlier (~50 chars) on vertical overlays than Long Videos
          (~60 chars) on desktop and mobile browse feeds. Test your title live:
        </p>

        <div className="format-pills" role="group" aria-label="Video format selector">
          <button
            type="button"
            className={`format-pill${format === "long" ? " active" : ""}`}
            aria-pressed={format === "long"}
            onClick={() => setFormat("long")}
          >
            Long Video (&le;60ch)
          </button>
          <button
            type="button"
            className={`format-pill${format === "short" ? " active" : ""}`}
            aria-pressed={format === "short"}
            onClick={() => setFormat("short")}
          >
            YouTube Short (&le;50ch)
          </button>
        </div>

        <label htmlFor="title-tester-input" className="sr-only">
          YouTube title input
        </label>
        <input
          id="title-tester-input"
          type="text"
          className="tester-input"
          value={titleText}
          onChange={(e) => setTitleText(e.target.value)}
          placeholder="Type a YouTube title to check mobile cutoff..."
        />

        <div className="meter-track">
          <div
            id="title-tester-fill"
            className="meter-fill"
            style={{
              width: `${pct}%`,
              background: over ? "var(--rose)" : "var(--emerald)",
            }}
          />
        </div>

        <div className="tester-meter-meta">
          <span
            id="title-tester-status"
            style={{ color: over ? "var(--rose)" : "var(--emerald)" }}
          >
            {statusMessage}
          </span>
          <strong id="title-tester-count">
            {len} / {limit} chars
          </strong>
        </div>
      </div>

      <div className="panel-mock">
        <div className="metric-label">Simulated YouTube Mobile Card</div>
        <div className="feed-card-frame">
          <div
            id="feed-thumb-banner"
            className={`feed-thumb-banner${isShort ? " short-mode" : ""}`}
          >
            <span id="feed-format-badge" className="feed-thumb-badge">
              {isShort ? "SHORTS FEED (<=50ch)" : "LONG-FORM FEED (<=60ch)"}
            </span>
            <span id="feed-duration-badge" className="feed-thumb-badge">
              {isShort ? "0:34" : "14:22"}
            </span>
          </div>
          <div className="feed-card-meta">
            <div id="title-tester-preview" className="feed-preview-title">
              {previewTitle}
            </div>
            <div className="feed-preview-sub">
              StudioPulse Demo Channel &bull; Ready for Gemini Critic scoring
            </div>
          </div>
        </div>
        <a href={`${appBaseUrl}/dashboard`} className="btn btn-primary">
          Optimize Full Video in App &rarr;
        </a>
      </div>
    </div>
  );
}
