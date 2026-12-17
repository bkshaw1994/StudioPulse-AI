# StudioPulse AI v2 — Static Marketing Website

Standalone, zero-build static marketing site (`index.html`, `styles.css`, `app.js`, `favicon.svg`, `og-preview.svg`, `robots.txt`, `sitemap.xml`, `site.webmanifest`) built to introduce StudioPulse AI v2 to creators, rank cleanly for YouTube creator workflows, and route visitors straight into the web application.

## Included Files
- `index.html` — Semantic landing page with hero Before/After toggle, capabilities strip, module cards, interactive workflow tabs, live Long vs. Shorts mobile title preview card, creator use-cases, architecture/security section, FAQ accordion, and `SoftwareApplication` + `FAQPage` JSON-LD structured data.
- `styles.css` — Dusk & Paper theme variables matching StudioPulse AI, scroll-reveal states, reduced-motion support, and responsive mobile/tablet/desktop layouts.
- `app.js` — Theme switcher, mobile navigation drawer, Before/After toggle, ARIA-aware tabs, live YouTube Mobile/Shorts preview tester, FAQ accordion, scroll-reveal observer, and dynamic app URL rewriting.
- `og-preview.svg` & `favicon.svg` — Social preview graphic (`1200x630`) and vector brand mark.
- `robots.txt`, `sitemap.xml`, `site.webmanifest` — Search engine crawl and web manifest files.

## Production Configuration Checklist
Before deploying to production:
1. Update `<meta name="studiopulse-app-url" content="http://localhost:3000" />` in `index.html` to your live StudioPulse web app URL (or test with `?app=https://app.yourdomain.com`).
2. Update `<link rel="canonical">`, `og:url`, and `SoftwareApplication.url` in `index.html`, plus `robots.txt` and `sitemap.xml`, to match your deployed marketing domain.

## Local Preview
```bash
python3 -m http.server 4000 --bind 0.0.0.0 --directory marketing
```
Open `http://localhost:4000`.
