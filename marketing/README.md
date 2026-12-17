# StudioPulse AI v2 — Next.js Marketing Website (`marketing/`)

SSR-enabled Next.js 15 (App Router, TypeScript) marketing website built to introduce StudioPulse AI v2, rank cleanly for YouTube creator workflows, and route visitors straight into the web application.

## Included Structure
- `src/app/layout.tsx` — Dynamic SSR root layout reading the theme cookie (`paper` / `dusk`), canonical metadata, Open Graph + Twitter/X Card tags, robots, and web manifest.
- `src/app/page.tsx` — Server Component rendering all marketing sections, the 6-driver Creator Engagement Growth section, and structured JSON-LD `@graph` (`WebSite`, `WebPage`, `BreadcrumbList`, `SoftwareApplication`, `HowTo`, `FAQPage`), resolving `?app=` or `NEXT_PUBLIC_APP_URL` directly during SSR.
- `src/app/robots.ts` & `src/app/sitemap.ts` — Dynamic `robots.txt` and `sitemap.xml` routes driven by `NEXT_PUBLIC_MARKETING_URL`.
- `src/components/` — Modular interactive React Client Components (`MarketingHeader`, `HeroPreviewToggle`, `WorkflowTabs`, `TitleCheckerDemo`, `FaqAccordion`, `RevealObserver`).
- `public/` — `favicon.svg`, `og-preview.svg`, and `site.webmanifest`.

## Environment Variables (`marketing/.env.example`)
- `NEXT_PUBLIC_APP_URL` — Live StudioPulse Next.js app URL (default `http://localhost:3000`)
- `NEXT_PUBLIC_MARKETING_URL` — Live canonical marketing domain (default `https://studiopulse-ai.vercel.app`)

## Local Development & Build
```bash
cd marketing
npm install --ignore-scripts
npm run dev
```
Open `http://localhost:4000`.
