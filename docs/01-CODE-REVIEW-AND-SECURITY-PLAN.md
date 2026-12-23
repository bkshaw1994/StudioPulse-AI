# StudioPulse AI v2 — Code Review & Security Remediation Plan

Branch: `fix/code-review-security-hardening`

---

## Scope Audited
- **Backend (`/backend`)**: Security (`SecurityConfig`, `JwtService`, `ApiRateLimitFilter`, `UploadSecurityValidator`), Services (`AuthService`, `SettingsService`, `ApiKeyEncryptionService`, `YoutubePublishService`, `InstagramPublishService`, `YoutubeIngestionService`, `YoutubeAutoReplyService`, `VideoCutService`, `ShortsQueueService`, `ThumbnailStudioService`, `AiOrchestratorService`, `AiJobService`, `SupabaseSyncService`), Controllers, `GlobalExceptionHandler`, `application.yml`, `SchemaMigrationService`.
- **Frontend (`/frontend`)**: Next.js pages & `ClientView.tsx`, `components/`, `lib/api.ts`, `store/`, `next.config.ts`, `package.json`, auth/session handling.
- **Marketing (`/marketing`)**: `/api/waitlist/route.ts`, `WaitlistSubscribeForm.tsx`, `next.config.ts`, `package.json`.
- **Infrastructure & Config**: `.github/workflows/ci.yml`, `docker-compose.yml`, `run.sh`, `.env.example`, `frontend/.env.example`, `SECURITY_CHECKLIST.md`.

---

## Prioritized Remediation Plan

### Phase 1 — Critical & High Security Vulnerabilities

1. **Startup Secret Guardrails & Hardcoded Dev Defaults Removal**
   - Move local dev defaults into `application-dev.yml` / clean placeholders in `.env.example` & `frontend/.env.example`, disable `SWAGGER_ENABLED` by default in non-dev config, and add startup guardrails in `JwtService` and `ApiKeyEncryptionService` so known dev fallback secrets fail startup outside `dev`/`test` profiles.
   - Bind `docker-compose.yml` Postgres & Redis ports to `127.0.0.1`.

2. **Rate-Limiting Hardening & Waitlist Anti-Abuse (`ApiRateLimitFilter` + `WaitlistController` + `marketing/api/waitlist`)**
   - Fix `X-Forwarded-For` spoofing in `ApiRateLimitFilter` (`extractClientIp` trusts forwarded headers only when `remoteAddr` is a trusted loopback/private proxy).
   - Bound `counters` eviction cleanly under concurrent traffic within 60s.
   - Apply strict `auth` rate limits to `/api/public/**` and `ai` rate limits to `/api/thumbnails/**`, `/api/shorts-queue/from-video`, `/api/shorts-queue/sync-uploads`, `/api/shorts-queue/*/ai-enhance*`, `/api/youtube/auto-reply/preview`, and `/api/youtube/auto-reply/scan`.
   - Harden `marketing/src/app/api/waitlist/route.ts` and `WaitlistController.java`: propagate `429`/validation responses instead of bypassing via direct Supabase REST, add IP rate limiting in Next.js route, tighten email & `youtubeChannelUrl` validation, handle concurrent duplicate races cleanly, and remove subscriber UUID/timestamp enumeration oracle from public responses.

3. **Daily Free-Tier AI Quota Enforcement (`SettingsService` + `ShortsQueueService`)**
   - Enforce `dailyFreeRuns` limit inside `SettingsService.resolveKeyForExecution` (throwing `429 Too Many Requests` via `AiServiceException` when exhausted), perform atomic quota increment where possible, and account quota on Shorts Queue Gemini executions.

4. **SSRF, Redirect & OAuth Security Hardening (`InstagramPublishService`, `YoutubePublishService`, `YoutubeIngestionService`)**
   - Validate Meta `uploadUri` scheme (`https`) and hostname allowlist (`facebook.com`, `instagram.com`) before transmitting `Authorization: OAuth ...`.
   - Restrict custom `normalizeCustomRedirectUri` callback paths (`/api/instagram/oauth/callback`).
   - Switch `JavaHttpTransport` and `YoutubeIngestionService` `HttpClient` to `HttpClient.Redirect.NEVER` and validate `captionTracks` `baseUrl` (`https` + `*.youtube.com` / `*.googlevideo.com`).
   - Validate OAuth `state` before reflecting `error` messages in callbacks and return fixed safe error codes rather than raw query/exception messages.

5. **Subprocess Timeout Deadlock, FFmpeg Filter Injection & Disk Hygiene (`VideoCutService`, `InstagramPublishService`, `UploadSecurityValidator`)**
   - Fix `readAllBytes()` before `waitFor()` deadlock in `VideoCutService.executeProcess` and `InstagramPublishService` transcode helper by draining bounded stdout/stderr asynchronously before enforcing `waitFor(timeout)`.
   - Replace inline `drawtext=text='...'` with UTF-8 `textfile=<temp>` in `VideoCutService` to eliminate FFmpeg filtergraph text injection, escape `'` cleanly in `escapeFilterPath`, and clean up `runToken*` / `<shortId>_raw.mp4` temp files on failure/deletion.
   - Enforce symlink rejection (`Files.isSymbolicLink`) / realpath containment in `UploadSecurityValidator.resolveContainedPath` and route `ShortsQueueService.toResponse` clip checks through `resolveClipPath`.
   - Enforce image size cap & `UploadSecurityValidator.validateImagePayload` on `YoutubeThumbnailDownloader` in `ThumbnailStudioService`, and move `java.awt.headless` out of per-request thread execution.

---

### Phase 2 — Auth Race Conditions, Error Redaction, Transaction Boundaries & Resource Bounds

6. **Refresh Token Atomicity & Secret/Path Redaction**
   - Prevent concurrent refresh-token reuse races in `AuthService.refresh` (`RefreshTokenRepository.revokeIfActive` atomic conditional update).
   - Remove email PII from `UsernameNotFoundException` in `CustomUserDetailsService`.
   - Redact URLs, tokens, API keys, and filesystem paths centrally inside `GlobalExceptionHandler.sanitizeDetail`, `AiOrchestratorService.sanitizeErrorMessage`, and `ShortsQueueController.handleCutExecutionFailure`.
   - Redact `password_hash` and `token_hash` and omit encrypted BYOK/OAuth fields from `SupabaseSyncService` mirroring.

7. **Transaction Boundaries, Bounded Caches & Bugs (`ShortsQueueService`, `YoutubePublishService`, `AiJobService`)**
   - Move subprocess/FFmpeg execution (`cutClipNow`) and long HTTP/AI calls out of `@Transactional` scopes so failed statuses persist reliably instead of rolling back.
   - Bound `AiJobService.localJobStore`, bound `ShortsQueueService.clientCache` (SHA-256 keyed + bounded size) & cap concurrent cuts with a `Semaphore`, and sweep expired entries in OAuth `localStateFallback` maps.
   - Fix `ShortsQueueService.createFromLongVideo` stale publish fields reset on `regenerate == true`, `ensureShortsCaption` `&...` parameter stripping, early `break` in `syncNewLongUploads`, and `@Valid @Size(max = 50)` DTO bounds (`SyncNewLongUploadsRequest`, `ThumbnailUploadRequest` length pre-check).

---

### Phase 3 — Frontend, Marketing & CI/CD Security & Code Quality Fixes

8. **Frontend Security Headers, Safe URLs & Session Guard Fixes**
   - Add `safeHttpUrl` and `safeOauthAuthorizeUrl` helpers (`frontend/src/lib/safeUrl.ts`), guarding `window.location.href` OAuth redirects, dynamic `<a href>` / `<img src>` URLs, and standardizing `rel="noopener noreferrer"`.
   - Update `frontend/next.config.ts` CSP (`frame-src` YouTube embeds, Instagram CDN `img-src`, `form-action 'self'`, `Strict-Transport-Security`, omit `'unsafe-eval'` in production) and add strict CSP + HSTS to `marketing/next.config.ts`.
   - Fix `SessionIdleGuard.tsx` multi-tab `LAST_ACTIVITY_KEY` warning dismissal, strict `!refreshed` logout, and `clearWorkspaceState()` dispatch.
   - Add `keepalive: true` + `AbortSignal.timeout(3000)` to `api.logout()`, `encodeURIComponent` on route parameters, and map OAuth error query params cleanly.

9. **Frontend Reliability, Memory Leaks & Accessibility**
   - Gate `comment-auto-reply` & `history` pages on `loading`/`user`, handle `workspaceError && !channel` on `dashboard/ClientView.tsx`, and add `error.tsx` & `global-error.tsx` boundaries.
   - Fix `URL.createObjectURL` leak in `projects/[id]/ClientView.tsx`, `connectUrl` reset bug in `dashboard/ClientView.tsx`, `profile` celebration reset on refresh, `shorts-queue` poll unmount cancellation, and `CopyButton` timer cleanup.
   - Add `role="dialog" aria-modal="true"` + Escape handling on dialogs (`ProjectModal`, `VersionDiffDrawer`, `shorts-queue` preview modal) and `aria-label` on icon buttons in `StudioShell.tsx`.

10. **CI/CD Supply Chain & Documentation Accuracy**
    - Harden `.github/workflows/ci.yml` (`permissions: contents: read`, audit both `frontend` & `marketing` at `--audit-level=high`, expand secret scan patterns), harden `run.sh` (`set -uo pipefail`, `npm ci --ignore-scripts`), and update `SECURITY_CHECKLIST.md` accurately.
