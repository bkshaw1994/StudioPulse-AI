# StudioPulse AI v2 — Step-by-Step Deployment Guide (Vercel + Java Backend Container + Supabase)

This guide covers deploying StudioPulse AI v2 using **Vercel Environment Variables** directly (no external vault tool required):

- **Frontend Studio App (`frontend/`)** → **Vercel** (Next.js 15 + Node 22)
- **Marketing Site (`marketing/`, optional)** → **Vercel** (Static HTML/CSS/JS)
- **Backend API (`backend/`)** → **Render / Railway / Fly.io / Google Cloud Run** via [`backend/Dockerfile`](backend/Dockerfile)
- **Database & Redis** → **Supabase / PostgreSQL 16** + **Upstash / Redis 7**

---

## Can You Deploy the Java Spring Boot Backend (`backend/`) on Vercel?

**No.** Vercel does **not** run Java 21 / Spring Boot JVM servers, Maven builds, Dockerfiles, or system binaries like `ffmpeg` and `yt-dlp`.

- **Deploy on Vercel:** `frontend/` (Next.js) and optionally `marketing/` (static site).
- **Deploy on a Container Host:** `backend/` using [`backend/Dockerfile`](backend/Dockerfile) on **Render**, **Railway**, **Fly.io**, or **Google Cloud Run**.

```text
Browser ─▶ Vercel (frontend/) ──[NEXT_PUBLIC_API_URL + CORS]──▶ Java 21 Container (backend/Dockerfile)
                                                                      ├── PostgreSQL (or Supabase Postgres)
                                                                      ├── Redis 7 (rate limiting & cache)
                                                                      ├── Supabase PostgREST Sync (optional)
                                                                      └── Google Gemini + YouTube OAuth APIs
```

---

## Step 1 — Prepare Your Secrets

1. Generate strong `>= 32` character production secrets (never use dev placeholder values):
   ```bash
   openssl rand -base64 36   # Use for JWT_SECRET
   openssl rand -base64 36   # Use for ENCRYPTION_MASTER_KEY
   ```
   > Keep `ENCRYPTION_MASTER_KEY` unchanged across redeploys — changing it makes previously encrypted user BYOK Gemini keys and YouTube OAuth tokens unreadable.

2. Gather your credentials:
   - `GEMINI_API_KEY` from Google AI Studio
   - `SUPABASE_URL` and rotated `SUPABASE_SECRET_KEY` from Supabase Project Settings → API Keys
   - *(Optional)* `YOUTUBE_OAUTH_CLIENT_ID` and `YOUTUBE_OAUTH_CLIENT_SECRET` from Google Cloud Console

---

## Step 2 — Provision PostgreSQL & Redis

1. **PostgreSQL:**
   - Either use your **Supabase PostgreSQL** connection string (`jdbc:postgresql://...`), or provision PostgreSQL 16 on Render/Neon/Railway with `SUPABASE_SYNC_ENABLED=true`.
   - Migrations (`V1`–`V10`) run automatically on backend startup via `SchemaMigrationService`.

2. **Redis 7:**
   - Create a Redis instance (Upstash Redis, Render Key Value, or Railway Redis) and note `REDIS_HOST` and `REDIS_PORT`.

---

## Step 3 — Deploy the Java 21 Backend (`backend/Dockerfile`)

Deploy `backend/` **first** so you have its live HTTPS URL (`https://your-backend-domain`) before deploying on Vercel.

1. Create a **Web Service** from this GitHub repository on **Render**, **Railway**, **Fly.io**, or **Google Cloud Run**:
   - **Root Directory / Docker Context:** `backend`
   - **Dockerfile Path:** `backend/Dockerfile` *(Java 21, `ffmpeg`, `yt-dlp`, non-root user, `/actuator/health`)*
   - **Port:** `8080`
   - **Health Check Path:** `/actuator/health`

2. Add these **Environment Variables** in your backend host's dashboard *(set `CORS_ALLOWED_ORIGINS` and `FRONTEND_URL` temporarily, then update with your live Vercel domain in Step 5)*:
   ```dotenv
   SERVER_PORT=8080

   # Database & Redis
   DB_URL=jdbc:postgresql://<host>:<port>/<db>?sslmode=require
   DB_USERNAME=<db-username>
   DB_PASSWORD=<db-password>
   REDIS_HOST=<redis-host>
   REDIS_PORT=6379

   # Supabase Sync (set SUPABASE_SYNC_ENABLED=false if DB_URL points directly to *.supabase.co)
   SUPABASE_SYNC_ENABLED=true
   SUPABASE_URL=https://your-project-ref.supabase.co
   SUPABASE_SECRET_KEY=<your-supabase-secret-key>

   # Security, JWT & Encryption
   JWT_SECRET=<your-32plus-char-jwt-secret>
   JWT_EXPIRATION_MS=900000
   JWT_REFRESH_EXPIRATION_MS=604800000
   ENCRYPTION_MASTER_KEY=<your-32plus-char-encryption-key>

   # Vercel CORS & OAuth Redirects
   CORS_ALLOWED_ORIGINS=https://your-app.vercel.app,https://*.vercel.app
   FRONTEND_URL=https://your-app.vercel.app
   YOUTUBE_OAUTH_REDIRECT_URI=https://your-backend-domain/api/youtube/oauth/callback

   # AI & Quotas
   GEMINI_API_KEY=<your-gemini-api-key>
   GEMINI_MODEL=gemini-3.5-flash-lite
   GEMINI_PRIMARY_MODEL=gemini-4-hydrogen
   GEMINI_FAST_MODEL=gemini-3.5-flash-lite
   DAILY_FREE_QUOTA=10

   # Upload Limits (defaults to 8MB if omitted; increase for larger Shorts video uploads)
   MULTIPART_MAX_FILE_SIZE=100MB
   MULTIPART_MAX_REQUEST_SIZE=110MB

   # Optional Server-Wide Google OAuth Client
   YOUTUBE_OAUTH_CLIENT_ID=<your-client-id>.apps.googleusercontent.com
   YOUTUBE_OAUTH_CLIENT_SECRET=<your-client-secret>
   ```

3. Confirm health check returns `{"status":"UP"}`:
   ```bash
   curl https://your-backend-domain/actuator/health
   ```

---

## Step 4 — Deploy the Next.js App (`frontend/`) on Vercel

1. Go to **Vercel Dashboard → Add New → Project** and import your GitHub repository.
2. Under **Configure Project**:
   - **Root Directory:** `frontend` *(loads [`frontend/vercel.json`](frontend/vercel.json) and Node `22.x` from [`frontend/package.json`](frontend/package.json))*
   - **Framework Preset:** `Next.js`
3. Open **Environment Variables** in Vercel and add these directly in the Vercel UI (apply to **Production**, **Preview**, and **Development**):

   | Variable Name | Value | Required |
   | :--- | :--- | :---: |
   | `NEXT_PUBLIC_API_URL` | `https://your-backend-domain` *(no trailing `/`)* | **Yes** |
   | `NEXT_PUBLIC_IDLE_WARNING_MS` | `840000` | Optional |
   | `NEXT_PUBLIC_IDLE_LOGOUT_GRACE_MS` | `60000` | Optional |

   > **Important:** Do **not** add `GEMINI_API_KEY`, `SUPABASE_SECRET_KEY`, `JWT_SECRET`, `ENCRYPTION_MASTER_KEY`, or `DB_PASSWORD` in Vercel — all database, AI, and Supabase operations run securely in the backend container.

4. Click **Deploy** and copy your live Vercel URL (e.g., `https://studiopulse-ai.vercel.app`).

---

## Step 5 — Connect Back-References (CORS + Google OAuth)

1. Update these on your **Backend host** with your real Vercel URL:
   - `CORS_ALLOWED_ORIGINS=https://studiopulse-ai.vercel.app,https://*.vercel.app`
   - `FRONTEND_URL=https://studiopulse-ai.vercel.app`
2. In **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client IDs**, add Authorized Redirect URI:
   ```text
   https://your-backend-domain/api/youtube/oauth/callback
   ```
3. Redeploy/restart the backend so the updated CORS & redirect settings apply.

---

## Step 6 — Deploy the Marketing Site (`marketing/`) on Vercel *(Optional)*

1. Update production URLs in [`marketing/index.html`](marketing/index.html), [`marketing/robots.txt`](marketing/robots.txt), and [`marketing/sitemap.xml`](marketing/sitemap.xml) (`<meta name="studiopulse-app-url" ...>`, canonical, and `og:url`).
2. Create a second Vercel project pointing to **Root Directory = `marketing`** (uses [`marketing/vercel.json`](marketing/vercel.json); no environment variables needed) and click **Deploy**.

---

## Automated Deployments via GitHub Actions (`.github/workflows/deploy.yml`)

Every push to `main` (or manual **Actions → StudioPulse AI v2 Deploy → Run workflow**) runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):
1. **`deploy-backend`**: Builds [`backend/Dockerfile`](backend/Dockerfile), publishes `ghcr.io/<owner>/studiopulse-ai-backend:latest` to GitHub Container Registry, and triggers `RENDER_DEPLOY_HOOK_URL` (if configured).
2. **`deploy-frontend`**: Pulls Vercel production settings (`vercel pull`), builds Next.js cleanly, and deploys `frontend/` to Vercel.
3. **`deploy-marketing`**: Deploys `marketing/` to Vercel (when configured).

### GitHub Repository Secrets to Add (`Settings → Secrets and variables → Actions`)

| GitHub Secret | Where to Get It | Required For |
| :--- | :--- | :--- |
| `VERCEL_TOKEN` | Vercel Account Settings → Tokens → Create Token | `deploy-frontend` & `deploy-marketing` |
| `VERCEL_ORG_ID` | Vercel Team/Account Settings → General → Team/User ID (or `.vercel/project.json`) | `deploy-frontend` & `deploy-marketing` |
| `VERCEL_FRONTEND_PROJECT_ID` | Vercel `frontend` Project → Settings → General → Project ID | `deploy-frontend` |
| `VERCEL_MARKETING_PROJECT_ID` | Vercel `marketing` Project → Settings → General → Project ID | `deploy-marketing` *(optional)* |
| `RENDER_DEPLOY_HOOK_URL` | Render Service → Settings → Deploy Hook URL *(or point your container host to `ghcr.io/<owner>/studiopulse-ai-backend:latest`)* | `deploy-backend` *(optional)* |

---

## Step 7 — Smoke Test Production

Open `https://studiopulse-ai.vercel.app`:
1. Visit `/register` and test signing up with a YouTube Channel URL or Google OAuth Token.
2. Verify the first-time creator tutorial opens on `/dashboard` and saves `onboardingCompleted = true`.
3. Run an AI Publishing Kit generation and verify streaming + analytics work with zero CORS/CSP errors in browser DevTools.
