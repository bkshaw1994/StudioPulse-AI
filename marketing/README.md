# StudioPulse AI v2 — Static Marketing Website

Standalone, zero-build static marketing site (`index.html`, `styles.css`, `app.js`, `favicon.svg`) built to introduce StudioPulse AI v2 to creators and link visitors directly into the web application.

## Files
- `index.html` — Semantic landing page with hero, product modules, interactive workflow tabs, live mobile title cutoff tester, architecture/security overview, FAQ accordion, and app CTAs.
- `styles.css` — Dusk & Paper theme variables matching StudioPulse AI and responsive grid breakpoints across mobile, tablet, and desktop.
- `app.js` — Theme switcher, mobile navigation drawer, interactive tabs, live title checker, FAQ accordion, and dynamic app URL rewriting.
- `favicon.svg` — Vector logo icon.

## Pointing to Your Deployed App URL
All CTAs (`Launch App`, `Sign In`, `Create Free Account`, etc.) use `data-app-route="/..."` and resolve against:
1. Optional URL query override: `?app=https://app.studiopulse.ai`
2. `<meta name="studiopulse-app-url" content="http://localhost:3000" />` in `index.html`

Update the `<meta name="studiopulse-app-url" ...>` tag before deploying to production so every button opens your hosted StudioPulse frontend.

## Local Preview
```bash
python3 -m http.server 4000 --directory marketing
```
Open `http://localhost:4000`.

## Static Hosting Deployment
Because there is no build step, deploy the `marketing/` folder directly to:
- **Vercel / Netlify / Cloudflare Pages:** Set root directory / publish directory to `marketing` with no build command.
- **GitHub Pages:** Serve from `/marketing` or copy `marketing/` contents to your Pages branch.
