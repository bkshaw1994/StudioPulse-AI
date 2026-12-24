# StudioPulse AI v2 — Security Hardening & Code Review Report

All prioritized security and code-review fixes from [01-CODE-REVIEW-AND-SECURITY-PLAN.md](./01-CODE-REVIEW-AND-SECURITY-PLAN.md) were implemented, tested, committed on branch `fix/code-review-security-hardening` (`b30d8c5`), pushed to `origin/fix/code-review-security-hardening`, and verified live.

---

## 1. Summary & Repository Metadata

| Item | Details |
| :--- | :--- |
| **Branch** | `fix/code-review-security-hardening` (created from `feat/ai-engaging-shorts-editor`) |
| **Commit** | `b30d8c5` (`60 files changed, 1122 insertions(+), 307 deletions(-)`) |
| **Scope Remediated** | `/backend` (Java 21 + Spring Boot 3.4.5), `/frontend` (Next.js App Router + TypeScript), `/marketing` (Next.js), Docker, CI/CD, and environment templates |
| **Overall Gate Status** | All backend unit/integration + JaCoCo 90% gates, frontend typecheck/coverage/build gates, marketing typecheck/build gates, and live `./run.sh` health probes passed |

---

## 2. Remediated Findings by Layer

### 2.1 Backend Security, Auth & Secret Hygiene

1. **Startup Secret Guardrails & Non-Dev Swagger Lockout**
   - `JwtService.java` and `ApiKeyEncryptionService.java` reject known hardcoded development fallback secrets when starting outside `dev`/`test` profiles.
   - Local development defaults live in `backend/src/main/resources/application-dev.yml` alongside `application-test.yml`, with `swagger-enabled: false` by default in `backend/src/main/resources/application.yml`.
   - `SecurityConfig.java` filters bare `"*"` wildcard CORS origin patterns so credentialed requests never pair with wildcard origins.

2. **Atomic Refresh-Token Rotation & Error/PII Redaction**
   - Added atomic `@Modifying` `revokeIfActive(id, now)` in `RefreshTokenRepository.java` and integrated it into `AuthService.java`.
   - Removed user email PII from `UsernameNotFoundException` in `CustomUserDetailsService.java`.
   - Added `GlobalExceptionHandler.sanitizeDetail(String)` across `GlobalExceptionHandler.java`, `AiOrchestratorService.java`, and `ShortsQueueController.java` to redact API keys, OAuth tokens, sensitive query params, and filesystem paths.
   - Updated `SupabaseSyncService.java` to redact `password_hash` and `token_hash` as `"[REDACTED]"` and omit encrypted BYOK/YouTube/Instagram key & IV fields from PostgREST mirroring.

3. **Rate-Limiting & Daily Quota Enforcement**
   - Fixed `X-Forwarded-For` spoofing in `ApiRateLimitFilter.java`, added bounded eviction (`MAX_TRACKED_BUCKETS = 10_000`), bounded `AiJobService.localJobStore` (`MAX_LOCAL_JOBS = 500`), and enforced `auth`/`ai` tier rate limits on `/api/public/**`, `/api/thumbnails/**`, `/api/shorts-queue/**`, and `/api/youtube/auto-reply/**`.
   - Enforced `dailyFreeRuns` quota checks in `SettingsService.resolveKeyForExecution` throwing HTTP `429`.

4. **SSRF, Open Redirect & OAuth Hardening**
   - Added `UploadSecurityValidator.validateAllowedRemoteUri` and enforced symlink/realpath containment in `UploadSecurityValidator.resolveContainedPath`.
   - Hardened `InstagramPublishService.java`, `YoutubePublishService.java`, `YoutubeIngestionService.java`, and `ThumbnailStudioService.java` with `HttpClient.Redirect.NEVER`, host allowlisting, state-before-error checks, image payload signature verification, and `java.awt.headless` static initialization.

5. **Subprocess Deadlock Prevention, Filter Injection Fix & Transaction Integrity**
   - Rewrote process execution in `VideoCutService.java` and `InstagramPublishService.java` to drain bounded (`2 MB`) stdout/stderr via virtual threads before `waitFor(timeout)`.
   - Replaced inline FFmpeg `drawtext=text='...'` with UTF-8 `textfile` inputs, removed `--remote-components ejs:github` from `yt-dlp`, added concurrency `Semaphore(4)` (`cutConcurrencyLimiter`) in `ShortsQueueService.java`, removed outer `@Transactional` around long cut/AI calls so `FAILED` states persist reliably, and added DTO bounds (`@Size`).

6. **Public Waitlist Anti-Enumeration**
   - Hardened `WaitlistController.java` to remove subscriber UUID/timestamp enumeration and concurrent duplicate failures.

---

### 2.2 Frontend, Marketing & Infrastructure Hardening

- Created `frontend/src/lib/safeUrl.ts` (`safeHttpUrl`, `safeOauthAuthorizeUrl`) with unit tests in `frontend/tests/safeUrl.test.mts`.
- Hardened CSP & HSTS headers in `frontend/next.config.ts` and `marketing/next.config.ts`, plus multi-tab `SessionIdleGuard.tsx` coordination and App Router `error.tsx` / `global-error.tsx` boundaries.
- Added sliding-window IP rate limiting and strict email/channel validation to `marketing/src/app/api/waitlist/route.ts`.
- Bound `docker-compose.yml` ports to `127.0.0.1`, hardened `run.sh` (`set -uo pipefail`, `npm ci --ignore-scripts`), scrubbed secret templates in `.env.example`, and tightened `.github/workflows/ci.yml`.

---

## 3. Verification Matrix (`fix/code-review-security-hardening`)

| Suite / Target | Command | Observed Result |
| :--- | :--- | :--- |
| **Backend Tests & JaCoCo** | `cd backend && ./mvnw clean test` | **89 tests run**, 0 failures, 0 errors, 0 skipped; 202 classes analyzed; **LINE `7624/8454` (`90.18%`)**, **INSTRUCTION `38854/42967` (`90.43%`)** (`BUILD SUCCESS`) |
| **Frontend Checks & Build** | `cd frontend && npm run typecheck && npm run test:coverage && npm run build` | `tsc --noEmit` 0 errors; **53/53 tests** passed across 7 suites (`93.06%` line coverage); 21 routes built (`exit 0`) |
| **Marketing Checks & Build** | `cd marketing && npm run typecheck && npm run build` | `tsc --noEmit` 0 errors; 7/7 routes built cleanly (`exit 0`) |
| **Live Full-Stack Runtime** | `./run.sh` (`dev` profile) | HTTP `200` on `/actuator/health` (`{"status":"UP"}`), `/shorts-queue`, `/youtube-publish`, and `/_next/static/css/app/layout.css` |
