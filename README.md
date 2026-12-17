# StudioPulse AI v2

Production-ready multimodal Creator Packaging & SEO Workspace built in a monorepo (`/backend` + `/frontend`) with **Java 25 (Virtual Threads) + Spring Boot 3.5**, **PostgreSQL 16**, **Redis 7**, **Bucket4j**, the **official Google GenAI Java SDK (`com.google.genai:google-genai`)**, and **Next.js 15 (App Router, TypeScript, Tailwind CSS)**.

---

## Key Capabilities

- **3 Multimodal Input Modes**:
  1. **Transcript / Notes**: Paste raw transcripts or bullet notes to run the 3-step chained Gemini pipeline.
  2. **YouTube URL Ingestion + Media Clip**: Fetch YouTube metadata/descriptions and optionally attach audio/video clips via Gemini multimodal input.
  3. **Thumbnail & Title Packaging Critic (Vision)**: Upload a `PNG`/`JPG`/`WEBP` draft thumbnail + up to 3 title candidates to score mobile legibility, visual cleanliness, focal contrast, and curiosity gap, and flag redundant text repeated across image and title.
- **3-Step Chained Agent Pipeline**:
  - **Extractor (`gemini-3.5-flash-lite`)** → **Strategist (`gemini-4-hydrogen`)** → **Critic (`gemini-4-hydrogen`)** with schema-enforced structured JSON output (`responseMimeType("application/json")`).
  - Live SSE stage progress (`STAGE:EXTRACTING`, `STAGE:DRAFTING`, `STAGE:SCORING`, `DONE:<runId>`) via `POST /api/ai/generate/stream`.
  - Programmatic `YoutubeChapterValidator` guaranteeing `00:00` start, chronological order, `>= 10s` spacing, and `>= 3` chapters.
- **Surgical Section Regeneration & Version Diff**:
  - Regenerate individual sections (`TITLES | DESCRIPTION | SHORTS | HOOKS`) with modifiers (`PUNCHIER | SHORTER | MORE_TECHNICAL`) stored as child `GenerationRun` records (`parent_run_id`).
  - Side-by-side **Version Diff Drawer** to compare any two run snapshots and restore or cherry-pick sections.
- **Application History**:
  - A user-scoped History timeline records completed AI generations, project/channel changes, Shorts queue and publishing actions, thumbnail work, YouTube video edits, and settings changes.
  - The authenticated `GET /api/history` endpoint returns the latest 200 action types and timestamps only; it stores no titles, content, identifiers, or credentials.
- **Private Workspace Isolation**:
  - All workspace APIs require authentication and user-owned resources are checked against the signed-in user. AI cache entries and browser-side Shorts tracking are scoped per user; account changes clear in-memory workspace data.
  - Channel analytics only enriches publicly discoverable videos and confirms YouTube `privacyStatus` is `public`; private and unlisted videos are excluded.
- **YouTube Comment Auto-Reply**:
  - Opt-in background monitoring creates concise AI replies to new top-level comments on public videos. Replies are posted automatically when enabled; comment text and generated replies are not stored by StudioPulse.
  - Private/unlisted videos, channel-owner comments, and comments marked unsafe or spam are skipped. The channel's reply instructions are configurable, and monitoring can be disabled at any time.
- **Security, BYOK Encryption, Caching & Rate Limiting**:
  - Stateless JWT authentication (`/api/auth/register`, `/api/auth/login`, `/api/auth/me`) + strict user ownership checks.
  - **BYOK AES-256-GCM Encryption**: `PUT/GET/DELETE /api/settings/api-key` encrypts user Gemini keys with a random 12-byte IV per record; falls back to server `GEMINI_API_KEY` up to a daily free-tier quota (`DAILY_FREE_QUOTA`).
  - **Redis SHA-256 Response Cache** (`24h` TTL) returning `X-Cache: HIT` / `MISS`.
  - **Bucket4j Redis Rate Limiting** (`15 req/min` per user, `30 req/min` per IP) returning HTTP `429` with `Retry-After` and RFC 7807 `ProblemDetail`.
  - **OpenAPI / Swagger UI** at `http://localhost:8080/swagger-ui.html`.

---

## Startup Instructions

### One-command startup (macOS/Linux)

Install Java 25, Node.js 20 or newer, and Docker Desktop (or have local PostgreSQL 16 and Redis 7 running). From the repository root, run:

```bash
./run.sh
```

The script starts PostgreSQL and Redis with Docker Compose when Docker is available, then launches the backend and frontend. It uses local PostgreSQL/Redis if Docker is unavailable. Press `Ctrl+C` to stop the application servers; the database services remain running.

### 1. Infrastructure (PostgreSQL 16 + Redis 7)
Using Docker Compose:
```bash
docker compose up -d
```
Or ensure local PostgreSQL 16 (`localhost:5432`, database `studiopulse`) and Redis 7 (`localhost:6379`) are running.

### 2. Environment Configuration
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```
Set `ENCRYPTION_MASTER_KEY`, `JWT_SECRET`, and (optionally as fallback) `GEMINI_API_KEY` in `backend/.env`.

### 3. Run the Backend (`/backend`)
```bash
cd backend
./mvnw spring-boot:run
```
- API: `http://localhost:8080`
- Swagger UI: `http://localhost:8080/swagger-ui.html`
- Actuator Health: `http://localhost:8080/actuator/health`

### 4. Run the Frontend (`/frontend`)
```bash
cd frontend
npm install
npm run dev
```
- Workspace UI: `http://localhost:3000`

---

## Deploying to Vercel

StudioPulse AI consists of two Vercel-deployable web apps (`frontend/` and `marketing/`) plus the stateful Java 25 backend (`backend/`):

1. **Deploy the Next.js Studio App (`frontend/`) on Vercel:**
   - Import the repository in Vercel and set **Root Directory** to `frontend` (`frontend/vercel.json` is preconfigured for Next.js + Node 22).
   - Add Environment Variables in Vercel:
     - `NEXT_PUBLIC_API_URL=https://your-backend-domain`
     - `NEXT_PUBLIC_IDLE_WARNING_MS=840000`
     - `NEXT_PUBLIC_IDLE_LOGOUT_GRACE_MS=60000`

2. **Deploy the Static Marketing Site (`marketing/`) on Vercel (Optional):**
   - Create a second Vercel project pointing to **Root Directory** `marketing` (`marketing/vercel.json` configures clean URLs and security headers).
   - Update canonical URLs and `<meta name="studiopulse-app-url">` in `marketing/index.html` to point to your live Vercel URLs.

3. **Host the Spring Boot Backend (`backend/Dockerfile`) & Data Services:**
   - Deploy `backend/Dockerfile` (Java 25, `ffmpeg`, and `yt-dlp` included) on Render, Railway, Fly.io, or Cloud Run with PostgreSQL (or Supabase) and Redis.
   - Set these backend environment variables:
     - `CORS_ALLOWED_ORIGINS=https://your-app.vercel.app,https://*.vercel.app`
     - `FRONTEND_URL=https://your-app.vercel.app`
     - `YOUTUBE_OAUTH_REDIRECT_URI=https://your-backend-domain/api/youtube/oauth/callback`
     - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `REDIS_HOST`, `REDIS_PORT`, `JWT_SECRET`, `ENCRYPTION_MASTER_KEY`, `GEMINI_API_KEY`
     - Optional: `SUPABASE_SYNC_ENABLED=true`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`

---

## Verification Commands

- **Backend compilation & full unit/integration test suite**:
  ```bash
  cd backend && ./mvnw test
  ```
- **Frontend typecheck & production build**:
  ```bash
  cd frontend && npm run typecheck && npm run build
  ```

---

Developed by **Bishal Kumar Shaw** — [Portfolio](https://bishal-portfolio-chi.vercel.app/)
