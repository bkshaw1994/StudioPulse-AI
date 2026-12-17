"use client";

import { useState } from "react";

type TabId = "pipeline" | "formats" | "timing" | "publish";

interface WorkflowTabsProps {
  appBaseUrl: string;
}

const TABS: { id: TabId; label: string }[] = [
  { id: "pipeline", label: "3-Step AI Pipeline" },
  { id: "formats", label: "Shorts vs. Long Metrics" },
  { id: "timing", label: "Best Time & Day-Wise Data" },
  { id: "publish", label: "Shorts Queue & Direct Publish" },
];

export function WorkflowTabs({ appBaseUrl }: Readonly<WorkflowTabsProps>) {
  const [activeTab, setActiveTab] = useState<TabId>("pipeline");

  return (
    <div className="tabs-shell">
      <div className="tab-buttons" role="tablist" aria-label="Product capabilities">
        {TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-btn-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`tab-panel-${tab.id}`}
              className={`tab-btn${isSelected ? " active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id="tab-panel-pipeline"
        className={`tab-panel${activeTab === "pipeline" ? " active" : ""}`}
        role="tabpanel"
        aria-labelledby="tab-btn-pipeline"
        hidden={activeTab !== "pipeline"}
      >
        <div>
          <h3>Extractor &rarr; Strategist &rarr; Critic</h3>
          <ul className="tab-points">
            <li>Real-time SSE progress stages with zero full-page refreshes.</li>
            <li>Programmatic chapter validator enforcing 00:00 start &amp; 10s+ spacing.</li>
            <li>Surgical regeneration: rewrite only Titles, Description, Shorts, or Hooks.</li>
            <li>Version Diff Drawer compares any two runs side-by-side.</li>
          </ul>
          <a href={`${appBaseUrl}/dashboard`} className="btn btn-primary">
            Open Publishing Studio &rarr;
          </a>
        </div>
        <div className="panel-mock">
          <div className="mock-line">
            <strong>Rank #1 Title (Score: 94)</strong>
            <span className="pill-tag emerald">+24% CTR Hook</span>
          </div>
          <div className="mock-line">
            <span>00:00 Patch Meta Breakdown</span>
            <span>Valid ✓</span>
          </div>
          <div className="mock-line">
            <span>01:45 Ascent 1v4 Clutch Recovery</span>
            <span>Short Clip (32s)</span>
          </div>
          <div className="mock-line">
            <span>Exports: YouTube Studio &bull; Markdown &bull; Notion CSV</span>
            <span>1-Click</span>
          </div>
        </div>
      </div>

      <div
        id="tab-panel-formats"
        className={`tab-panel${activeTab === "formats" ? " active" : ""}`}
        role="tabpanel"
        aria-labelledby="tab-btn-formats"
        hidden={activeTab !== "formats"}
      >
        <div>
          <h3>Stop Judging Shorts by Long-Form Rules</h3>
          <ul className="tab-points">
            <li>Long-Form baseline tracks Browse/Search titles (&le;60ch) &amp; SEO depth.</li>
            <li>Shorts baseline tracks vertical overlay hooks (&le;50ch), #shorts, &amp; like rate.</li>
            <li>Compare upload cycle gaps and head-to-head top performers on dedicated routes.</li>
          </ul>
          <a href={`${appBaseUrl}/video-analytics`} className="btn btn-primary">
            Explore Content Analytics &rarr;
          </a>
        </div>
        <div className="panel-mock">
          <div className="mock-line">
            <span>Long Avg Views: 4,820</span>
            <span className="pill-tag">SEO Desc 9/10 ✓</span>
          </div>
          <div className="mock-line">
            <span>Shorts Avg Views: 18,450</span>
            <span className="pill-tag rose">Like Rate 6.4%</span>
          </div>
          <div className="mock-line">
            <span>Shorts Hook Discipline (&le;50ch)</span>
            <span>8 / 8 Crisp</span>
          </div>
        </div>
      </div>

      <div
        id="tab-panel-timing"
        className={`tab-panel${activeTab === "timing" ? " active" : ""}`}
        role="tabpanel"
        aria-labelledby="tab-btn-timing"
        hidden={activeTab !== "timing"}
      >
        <div>
          <h3>Know Exact Days &amp; Hours That Win Views</h3>
          <ul className="tab-points">
            <li>Timezone-aware Day &times; Time-of-Day performance heatmap.</li>
            <li>Separate next recommended upload date/hour for Long Videos and Shorts.</li>
            <li>Calendar Day-Wise log groups daily views with rest-day &amp; CSV export support.</li>
          </ul>
          <a href={`${appBaseUrl}/best-upload-time`} className="btn btn-primary">
            Open Upload Time Advisor &rarr;
          </a>
        </div>
        <div className="panel-mock">
          <div className="mock-line">
            <strong>Next Long Upload: Fri at 6:00 PM</strong>
            <span className="pill-tag emerald">+38% Lift</span>
          </div>
          <div className="mock-line">
            <span>Upload Unlisted by 4:00 PM for HD processing</span>
            <span>Lead Time</span>
          </div>
          <div className="mock-line">
            <strong>Next Short: Sat at 9:00 PM</strong>
            <span className="pill-tag">Night Peak</span>
          </div>
        </div>
      </div>

      <div
        id="tab-panel-publish"
        className={`tab-panel${activeTab === "publish" ? " active" : ""}`}
        role="tabpanel"
        aria-labelledby="tab-btn-publish"
        hidden={activeTab !== "publish"}
      >
        <div>
          <h3>9:16 Shorts Queue, Thumbnail Critic &amp; Safe Publish</h3>
          <ul className="tab-points">
            <li>Render 9:16 MP4 Shorts or stitched Mix summaries and preview before posting.</li>
            <li>Vision critic flags mobile legibility, visual clutter &amp; redundant title text.</li>
            <li>Direct Publish Beta tracks pre-edit views/likes and offers instant rollback.</li>
          </ul>
          <a href={`${appBaseUrl}/shorts-queue`} className="btn btn-primary">
            Open Shorts Queue &rarr;
          </a>
        </div>
        <div className="panel-mock">
          <div className="mock-line">
            <span>9:16 Mix Short (0.12s Crossfades)</span>
            <span className="pill-tag emerald">Ready MP4</span>
          </div>
          <div className="mock-line">
            <span>Mobile Legibility Score</span>
            <span className="pill-tag emerald">91 / 100</span>
          </div>
          <div className="mock-line">
            <span>Revision Snapshot &amp; 1-Click Rollback</span>
            <span>OAuth Beta</span>
          </div>
        </div>
      </div>
    </div>
  );
}
