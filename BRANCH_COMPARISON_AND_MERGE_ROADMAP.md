# Branch Comparison & Safe Step-by-Step Merge Roadmap

- **Comparison Base Branch:** `docs/branch-merge-roadmap` (branched from `main` at `ecd3741`)
- **Repository:** `StudioPulse-AI`
- **Total Branches Analyzed:** 10 existing branches (3 unmerged branch tips)

---

## 1. Branch Topology Overview

All 10 branches originate from `main` (`ecd3741`). Seven branches form a single linear chain ending at `feature/shorts-cut-enhancements`, while `feat/mobile-tablet-responsive` and `feat/marketing-site` sit on separate side branches.

```text
main (ecd3741)  <── docs/branch-merge-roadmap (current base)
├── feat/mobile-tablet-responsive (4d9aaf1)                         [+1 commit from main]
└── feat/test-coverage-90 (9c2e78a)                                 [+5 commits from main]
    ├── feat/marketing-site (3672702)                               [+6 commits from 9c2e78a]
    └── feat/live-stats-ranks-shorts-queue (3002122)                [+10 commits from 9c2e78a]
        └── feat/studio-milestones-thumbnail-picker-runner (3ec05e3)[+1 commit]
            └── feat/youtube-auto-reply-history-privacy (696fd65)   [+1 commit]
                (== security/hardening, identical commit 696fd65)
                └── ui/skeleton-loading-states (003eec6)            [+1 commit]
                    └── feature/shorts-cut-enhancements (f498c3b)   [+1 commit]
```

---

## 2. Comparison of All Branches vs. `docs/branch-merge-roadmap` (`main` @ `ecd3741`)

| Branch | Head Commit | Commits Ahead of `docs/branch-merge-roadmap` | Diff vs. `docs/branch-merge-roadmap` | Key Features / Scope | Relationship to Other Branches |
|---|---|---|---|---|---|
| `main` | `ecd3741` | 0 | Baseline (0 files) | Core StudioPulse AI v2 monorepo: `StudioShell` sidebar, Shorts ingestion, Channel/Content Analytics, Thumbnail Studio, YouTube Direct Publish Beta, refresh-token idle auto-logout | Ancestor of every branch |
| `feat/mobile-tablet-responsive` | `4d9aaf1` | 1 | 14 files (`+109 / -98`) | Responsive Tailwind breakpoints/grids/overflow fixes across 14 frontend files + semantic `<button>` accessibility fixes | Diverges directly from `main`; **not merged** into any other branch |
| `feat/test-coverage-90` | `9c2e78a` | 5 | 47 files (`+9,188 / -1,313`) | Redux Toolkit store, `PaginationBar`, Shorts vs. Long metrics split, `/best-upload-time`, `/day-wise-data`, `/upload-comparison`, independent pane scrolling, semantic `<button>` a11y, >=90% backend/frontend tests, CI hardening | Ancestor of `feat/marketing-site` and the entire upper feature chain |
| `feat/marketing-site` | `3672702` | 11 | 56 files (`+11,214 / -1,313`) | Adds standalone static marketing site in `marketing/` (9 files, `+2,026` over `9c2e78a`: Light Slate & Cobalt UI, live feed tester, SEO metadata) | Diverges from `feat/test-coverage-90`; **not merged** into the upper feature chain |
| `feat/live-stats-ranks-shorts-queue` | `3002122` | 15 | 79 files (`+17,238 / -1,534`) | Adds `QueuedShort` + migrations `V3`–`V7`, `VideoCutService` (9:16 ffmpeg Shorts cutting, Mix Short stitching, local file upload cutting, `ytInitialData` fallback), `/live-stats`, `/profile` ranks, `/shorts-queue`, Long/Shorts curves | Strict superset of `feat/test-coverage-90` |
| `feat/studio-milestones-thumbnail-picker-runner` | `3ec05e3` | 16 | 85 files (`+17,889 / -1,575`) | Adds root `run.sh`, `milestoneCelebrations.ts` + tests, `/profile` milestone sharing, thumbnail picker updates in `ThumbnailStudioPanel.tsx` | Strict superset of `feat/live-stats-ranks-shorts-queue` |
| `feat/youtube-auto-reply-history-privacy` | `696fd65` | 17 | 119 files (`+20,032 / -1,695`) | Adds `HistoryEvent` (`/history`, `V8`), `YoutubeAutoReplySettings`/`Attempt` (`/comment-auto-reply`, `V9`), YouTube privacy filtering/updates, JWT & service updates | Strict superset of `feat/studio-milestones-thumbnail-picker-runner`; **identical commit** to `security/hardening` |
| `security/hardening` | `696fd65` | 17 | 119 files (`+20,032 / -1,695`) | Points to the exact same commit `696fd65` as `feat/youtube-auto-reply-history-privacy` (0 diff between them) | Identical to `feat/youtube-auto-reply-history-privacy` |
| `ui/skeleton-loading-states` | `003eec6` | 18 | 122 files (`+20,303 / -1,745`) | Adds `StudioLoadingSkeleton.tsx` across 16 routes, `SECURITY_CHECKLIST.md`, root-cause-only error logging in `GlobalExceptionHandler.java`, HTTP 403 retry & URL/token redaction in `VideoCutService.java` | Strict superset of `security/hardening` |
| `feature/shorts-cut-enhancements` | `f498c3b` | 19 | 122 files (`+20,378 / -1,745`) | Adds `MIX_FADE_SECONDS = 0.12` fade-in/out on Mix Shorts, refined `drawtext` box/border/shadow styling, `-c:v copy` concat optimization, and unit tests | **Latest tip** of the entire 7-branch linear chain |

---

## 3. Why a Naive Merge Fails & What Overlaps Exist

Because `feat/test-coverage-90` through `feature/shorts-cut-enhancements` form a single linear ancestor chain, **merging `feature/shorts-cut-enhancements` brings in 7 branches at once** with zero conflicts against `docs/branch-merge-roadmap` (`main`).

The only branches requiring explicit integration after that are:
1. **`feat/marketing-site` (`3672702`):** Touches only `marketing/*` (9 new files). **Zero file overlap** and **0 conflicts** with `feature/shorts-cut-enhancements`.
2. **`feat/mobile-tablet-responsive` (`4d9aaf1`):** Touches 14 frontend files relative to `main`.
   - **8 files auto-merge cleanly** (Verify responsive classes remain intact after auto-merge):
     - `frontend/src/app/channel-analytics/page.tsx`
     - `frontend/src/app/globals.css`
     - `frontend/src/app/settings/page.tsx`
     - `frontend/src/components/ChannelAuditCard.tsx`
     - `frontend/src/components/StudioOutputCards.tsx`
     - `frontend/src/components/ThumbnailStudioPanel.tsx`
     - `frontend/src/components/VersionDiffDrawer.tsx`
     - `frontend/src/components/YoutubePublishBetaPanel.tsx`
   - **6 files have merge conflicts** because `feat/test-coverage-90`..`ui/skeleton-loading-states` refactored layouts, added Redux/pagination/skeletons, and independently converted `<div>` click handlers to `<button type="button">` (`51a37d7`):
     1. `frontend/src/app/dashboard/page.tsx`
     2. `frontend/src/app/projects/[id]/page.tsx`
     3. `frontend/src/app/video-analytics/page.tsx`
     4. `frontend/src/app/videos/[videoId]/page.tsx`
     5. `frontend/src/components/ChannelAnalyticsDashboard.tsx`
     6. `frontend/src/components/StudioShell.tsx`

---

## 4. Safe One-by-One Merge Path (Zero Lost Features)

> **Principle:** Merge along the ancestor chain in chronological/dependency order so every intermediate state stays buildable, then merge the two side branches (`feat/marketing-site`, `feat/mobile-tablet-responsive`), and finally audit responsive behavior on the 8 newer routes.

### Step-by-Step Merge Sequence

Execute all steps from `docs/branch-merge-roadmap` (or your chosen integration branch created from `main`):

#### Phase A — Fast-Forward / Merge the Linear Chain One by One

Each step below is a **clean fast-forward (0 conflicts)** when applied in order:

1. **Merge `feat/test-coverage-90`**
   ```bash
   git merge --no-ff feat/test-coverage-90
   ```
   - Brings in Redux Toolkit store, pagination, `/best-upload-time`, `/day-wise-data`, `/upload-comparison`, semantic a11y buttons, independent desktop pane scrolling, and test suites.

2. **Merge `feat/live-stats-ranks-shorts-queue`**
   ```bash
   git merge --no-ff feat/live-stats-ranks-shorts-queue
   ```
   - Brings in Flyway migrations `V3`–`V7`, `VideoCutService`, `ShortsQueueController`/`Service`, `/live-stats`, `/profile`, `/shorts-queue`, and Long/Shorts chart curves.

3. **Merge `feat/studio-milestones-thumbnail-picker-runner`**
   ```bash
   git merge --no-ff feat/studio-milestones-thumbnail-picker-runner
   ```
   - Brings in `run.sh`, milestone celebrations/sharing, and `ThumbnailStudioPanel` thumbnail picker updates.

4. **Merge `feat/youtube-auto-reply-history-privacy` (covers `security/hardening` too)**
   ```bash
   git merge --no-ff feat/youtube-auto-reply-history-privacy
   ```
   - Brings in Flyway migrations `V8`–`V9`, `/history`, `/comment-auto-reply`, YouTube privacy filtering, and auth/service updates.
   - *Note:* `security/hardening` points to the exact same commit (`696fd65`), so merging it afterward is a no-op (`Already up to date.`). You can run `git merge --no-ff security/hardening` just to confirm zero diff, or skip it since `696fd65` is already an ancestor.

5. **Merge `ui/skeleton-loading-states`**
   ```bash
   git merge --no-ff ui/skeleton-loading-states
   ```
   - Brings in `StudioLoadingSkeleton.tsx` across 16 routes, `SECURITY_CHECKLIST.md`, sanitized `GlobalExceptionHandler` logging, and `VideoCutService` HTTP 403 retry + URL/token redaction.

6. **Merge `feature/shorts-cut-enhancements`**
   ```bash
   git merge --no-ff feature/shorts-cut-enhancements
   ```
   - Brings in Mix Short 0.12s fade transitions, `drawtext` styling enhancements, and `-c:v copy` concat optimization.

---

#### Phase B — Merge the Standalone Marketing Site

7. **Merge `feat/marketing-site`**
   ```bash
   git merge --no-ff feat/marketing-site
   ```
   - **Expected conflicts:** 0 (adds only `marketing/*`).
   - Verify no root config files (`package.json`, `pom.xml`, `run.sh`) are overwritten (they are untouched in `9c2e78a..3672702`).

---

#### Phase C — Merge `feat/mobile-tablet-responsive` & Resolve the 6 Conflicts

8. **Merge `feat/mobile-tablet-responsive`**
   ```bash
   git merge --no-ff feat/mobile-tablet-responsive
   ```
   - **Expected conflicts (6 files):** Use the rule **"Keep ALL new logic/RTK/skeletons/a11y from `HEAD` (`OURS`), and layer the responsive Tailwind classes (`THEIRS`) on top"**:

| Conflicting File | What `HEAD` (`OURS`) Must Keep | What `feat/mobile-tablet-responsive` (`THEIRS`) Must Contribute |
|---|---|---|
| `frontend/src/components/StudioShell.tsx` | All nav links added in `feat/test-coverage-90`..`feat/youtube-auto-reply-history-privacy` (`/best-upload-time`, `/day-wise-data`, `/upload-comparison`, `/live-stats`, `/profile`, `/shorts-queue`, `/history`, `/comment-auto-reply`), semantic `<button>` backdrop | Outer wrapper `w-full max-w-full overflow-x-clip`, header padding `gap-2.5 sm:gap-3 px-3 sm:px-6`, title group `gap-2 sm:gap-3 min-w-0 flex-1`, `headerActions` wrapper `justify-end w-full sm:w-auto` |
| `frontend/src/app/dashboard/page.tsx` | RTK workspace hooks, `PaginationBar`, Shorts vs. Long split, `StudioLoadingSkeleton`, independent desktop pane scroll, semantic `<button>` history rows | `flex-wrap w-full sm:w-auto` on connect form, `w-full sm:w-56 min-w-0` input, `gap-4 sm:gap-6 px-3 sm:px-6 py-4 sm:py-6` container, `grid-cols-1 sm:grid-cols-3` pipeline stepper, `opacity-80 sm:opacity-0 sm:group-hover:opacity-100` delete icon (touch-visible on mobile), `flex-wrap sm:inline-flex w-full sm:w-auto` view tabs |
| `frontend/src/app/projects/[id]/page.tsx` | `StudioLoadingSkeleton`, independent desktop pane scroll, semantic `<button>` history rows | `gap-4 sm:gap-6 px-3 sm:px-6 py-4 sm:py-6` container, `grid-cols-1 sm:grid-cols-3` pipeline stepper, touch-visible delete icon (`opacity-80 sm:opacity-0`), `flex-wrap sm:inline-flex w-full sm:w-auto` tab bar |
| `frontend/src/app/video-analytics/page.tsx` | Shorts vs. Long split, `PaginationBar`, `StudioLoadingSkeleton`, new metrics/links | `px-3 sm:px-6 py-4 sm:py-6`, `grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5` KPI grid, `flex-col lg:flex-row` toolbar, `flex-1 sm:flex-none` filter tabs/selects, full-width mobile thumbnail (`w-full sm:w-28 aspect-video sm:aspect-auto sm:h-16`) |
| `frontend/src/app/videos/[videoId]/page.tsx` | `StudioLoadingSkeleton`, Shorts Queue / Shorts no-timestamp rules & extra actions | `px-3 sm:px-6 py-4 sm:py-6`, `flex-wrap sm:inline-flex w-full sm:w-auto` tab bar, `w-full sm:w-56 md:w-64 aspect-video sm:aspect-auto sm:h-36` thumbnail, `grid-cols-1 sm:grid-cols-3` stepper |
| `frontend/src/components/ChannelAnalyticsDashboard.tsx` | Long Avg / Short Avg benchmarks, Long & Shorts trajectory curves, Shorts vs. Long colors, `PaginationBar` | `grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6` KPI grid, `h-44 sm:h-52` charts with `overflow-hidden` SVG, `onClick={() => setHoveredIdx(idx)}` tap-to-inspect on mobile, `truncate min-w-0 flex-1` hover title, stacked mobile video cards & full-width thumbnails |

   - After resolving all 6 files:
     ```bash
     git add frontend/src/
     git commit
     ```

---

#### Phase D — Post-Merge Gap Check (Pages Added After `feat/mobile-tablet-responsive`)

Because `feat/mobile-tablet-responsive` predates `feat/test-coverage-90`, verify responsive layout (375px mobile & 768px tablet viewports) on the **8 newer routes** that were never touched by `4d9aaf1`:
- `frontend/src/app/best-upload-time/page.tsx`
- `frontend/src/app/day-wise-data/page.tsx`
- `frontend/src/app/upload-comparison/page.tsx`
- `frontend/src/app/live-stats/page.tsx`
- `frontend/src/app/profile/page.tsx`
- `frontend/src/app/shorts-queue/page.tsx`
- `frontend/src/app/history/page.tsx`
- `frontend/src/app/comment-auto-reply/page.tsx`

Also verify `globals.css` + `dashboard/page.tsx` + `projects/[id]/page.tsx` so desktop independent pane scrolling only activates at `lg:` and does not trap scroll on mobile/tablet.

---

## 5. Verification Checklist After Completing All Merges

Run the full verification suite before merging `docs/branch-merge-roadmap` (or your integration branch) back into `main`:

1. **Confirm every branch tip is now an ancestor of the integration branch:**
   ```bash
   git branch --no-merged HEAD
   # Expected output: empty (all 10 branches fully integrated)
   ```
2. **Backend build & tests (Java 25 + Maven + Flyway migrations `V1`–`V9`):**
   ```bash
   cd backend
   ./mvnw test
   ```
3. **Frontend typecheck, lint, unit tests, and production build:**
   ```bash
   cd frontend
   npm ci --ignore-scripts
   npx tsc --noEmit
   npm run lint
   npm test
   npm run build
   ```
4. **Marketing site sanity check:**
   ```bash
   # Serve static marketing/ directory locally and verify index.html, styles.css, app.js load with zero 404s
   python3 -m http.server 4173 --directory marketing
   ```
