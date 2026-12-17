import { cookies } from "next/headers";
import { FaqAccordion, type FaqEntry } from "@/components/FaqAccordion";
import { HeroPreviewToggle } from "@/components/HeroPreviewToggle";
import { MarketingHeader } from "@/components/MarketingHeader";
import { RevealObserver } from "@/components/RevealObserver";
import { TitleCheckerDemo } from "@/components/TitleCheckerDemo";
import { WaitlistSubscribeForm } from "@/components/WaitlistSubscribeForm";
import { WorkflowTabs } from "@/components/WorkflowTabs";

export const dynamic = "force-dynamic";

function resolveSafeHttpUrl(candidate: string | undefined, fallback: string): string {
  const target = (candidate || fallback).trim();
  try {
    const parsed = new URL(target);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      let originUrl = parsed.toString();
      while (originUrl.endsWith("/")) {
        originUrl = originUrl.slice(0, -1);
      }
      return originUrl;
    }
  } catch {
    // Fall back to default URL
  }
  let safeFallback = fallback.trim();
  while (safeFallback.endsWith("/")) {
    safeFallback = safeFallback.slice(0, -1);
  }
  return safeFallback;
}

const FAQ_ITEMS: FaqEntry[] = [
  {
    question: "When is StudioPulse AI v2 launching publicly?",
    answer:
      "StudioPulse AI v2 is launching soon! Enter your email in our Launch Notification form to get notified first on launch day—existing early-access creators can Sign In, Sign Up, or Launch the preview app directly from this portal.",
  },
  {
    question: "Do I need a Gemini API key to try StudioPulse AI?",
    answer:
      "No—each account includes a daily free-tier run allowance using the configured server key, and you can add or remove an encrypted personal BYOK key anytime in Settings for unlimited runs.",
  },
  {
    question: "Why does StudioPulse track Shorts separately from Long Videos?",
    answer:
      "Shorts and horizontal videos have completely different view curves, title cutoff thresholds (<=50ch vs <=60ch), and SEO rules. Keeping their baselines separate prevents skewed averages and false improvement alerts.",
  },
  {
    question: "How does Best Upload Time pick my next upload slot?",
    answer:
      "StudioPulse converts your channel upload timestamps into your chosen timezone, scores weekday and time-of-day windows separately for Long Videos and Shorts, and suggests the next highest-lift date and hour plus an Unlisted upload lead time.",
  },
  {
    question: "Can Direct Publish overwrite my YouTube video safely?",
    answer:
      "Yes—every push in Direct Publish (Beta) records a revision snapshot (previous title, description, tags, category, and baseline views/likes) so you can roll back in one click.",
  },
  {
    question: "Can StudioPulse cut 9:16 Shorts and reply to YouTube comments automatically?",
    answer:
      "Yes—the Shorts Queue cuts 9:16 vertical clips or stitched Mix Short summaries from long videos or local MP4/MOV uploads, and Comment Auto-Reply responds only to new public comments while excluding private and unlisted video content.",
  },
  {
    question: "How does StudioPulse AI help content creators get more YouTube engagement?",
    answer:
      "It improves every engagement signal together: higher CTR from mobile-safe titles and Vision Thumbnail Critique, stronger retention from 00:00 chapters and 9:16 Mix Shorts funnels, faster comment threads via public Comment Auto-Reply, and stronger initial velocity by scheduling uploads in your peak audience windows.",
  },
];

function buildStructuredData(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: `${siteUrl}/`,
        name: "StudioPulse AI v2",
        description:
          "AI YouTube packaging studio, 9:16 Shorts clipper, separate Shorts vs. Long-Form analytics, and optimal upload timing workspace.",
        inLanguage: "en-US",
        publisher: {
          "@type": "Person",
          name: "Bishal Kumar Shaw",
          url: "https://bishal-portfolio-chi.vercel.app/",
        },
      },
      {
        "@type": "WebPage",
        "@id": `${siteUrl}/#webpage`,
        url: `${siteUrl}/`,
        name: "StudioPulse AI v2 — YouTube SEO, Shorts Clipper & Upload Time Optimizer",
        description:
          "Grow faster on YouTube with StudioPulse AI v2: 3-step Gemini packaging, 9:16 Shorts auto-cutting, separate Shorts vs. Long analytics, Best Upload Time predictor, Thumbnail Critic, and Comment Auto-Reply.",
        isPartOf: { "@id": `${siteUrl}/#website` },
        primaryImageOfPage: {
          "@type": "ImageObject",
          url: `${siteUrl}/og-preview.svg`,
          width: 1200,
          height: 630,
        },
        datePublished: "2026-12-10",
        dateModified: "2026-12-17",
        inLanguage: "en-US",
        breadcrumb: { "@id": `${siteUrl}/#breadcrumb` },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${siteUrl}/#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: `${siteUrl}/`,
          },
        ],
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${siteUrl}/#software`,
        name: "StudioPulse AI v2",
        softwareVersion: "2.0",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        url: `${siteUrl}/`,
        screenshot: `${siteUrl}/og-preview.svg`,
        description:
          "AI-powered YouTube packaging studio, 9:16 Shorts auto-clipper, separate Shorts vs. Long Video analytics, Best Upload Time predictor, Day-Wise calendar logs, Thumbnail Vision Critic, Comment Auto-Reply, and OAuth Direct Publish.",
        featureList: [
          "3-Step Chained Google Gemini Pipeline (Extractor, Strategist, Critic)",
          "Programmatic 00:00 YouTube Chapters Validation",
          "9:16 Vertical Shorts Queue & Mix Short Summary Stitching",
          "Separate Shorts (<=50ch) and Long-Form (<=60ch) Video Metrics",
          "Localized Best Upload Day & Time Predictor with Heatmaps",
          "Day-Wise Upload Performance Log & CSV Export",
          "Live Channel Stats & Creator Milestone Ranks",
          "Vision Thumbnail CTR & Redundancy Critic",
          "Automated YouTube Public Comment Reply Workflow",
          "AES-256-GCM Encrypted BYOK Gemini API Keys",
          "Direct YouTube Metadata Publish with Revision Rollback (Beta)",
        ],
        author: {
          "@type": "Person",
          name: "Bishal Kumar Shaw",
          url: "https://bishal-portfolio-chi.vercel.app/",
        },
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
      },
      {
        "@type": "HowTo",
        "@id": `${siteUrl}/#howto`,
        name: "How to Optimize a YouTube Video with StudioPulse AI v2",
        description:
          "Package titles, 00:00 chapters, 9:16 Shorts clips, and optimal publish times in three steps.",
        step: [
          {
            "@type": "HowToStep",
            position: 1,
            name: "Extract Facts and Format Baselines",
            text: "Connect your YouTube channel URL or paste a video transcript so StudioPulse separates Long-Form and Shorts benchmarks.",
          },
          {
            "@type": "HowToStep",
            position: 2,
            name: "Generate Ranked Packaging and 9:16 Shorts",
            text: "Run the 3-step Gemini pipeline to create ranked <=60ch titles, 00:00-validated chapters, and ready-to-preview 9:16 Shorts clips.",
          },
          {
            "@type": "HowToStep",
            position: 3,
            name: "Schedule at Peak Hour and Publish Safely",
            text: "Pick the highest-lift weekday and hour in Best Upload Time and push metadata via OAuth Direct Publish with one-click revision rollback.",
          },
        ],
      },
      {
        "@type": "FAQPage",
        "@id": `${siteUrl}/#faq`,
        mainEntity: FAQ_ITEMS.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: item.answer,
          },
        })),
      },
    ],
  };
}

interface HomePageProps {
  searchParams: Promise<{ app?: string }>;
}

export default async function HomePage({ searchParams }: Readonly<HomePageProps>) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const initialTheme =
    cookieStore.get("studiopulse_marketing_theme_v3")?.value === "dusk" ? "dusk" : "paper";

  const defaultAppUrl = resolveSafeHttpUrl(process.env.NEXT_PUBLIC_APP_URL, "http://localhost:3000");
  const appBaseUrl = resolveSafeHttpUrl(params.app, defaultAppUrl);
  const siteUrl = resolveSafeHttpUrl(
    process.env.NEXT_PUBLIC_MARKETING_URL,
    "https://studiopulse-ai.vercel.app"
  );
  const structuredData = buildStructuredData(siteUrl);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <RevealObserver />
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <MarketingHeader initialTheme={initialTheme} appBaseUrl={appBaseUrl} />

      <main id="main-content">
        {/* Hero */}
        <section id="top" className="hero">
          <div className="container hero-grid">
            <div>
              <span className="eyebrow">
                <span className="pulse-dot" aria-hidden="true" />
                Launching Soon &bull; Early Access Waitlist Open
              </span>
              <h1>
                Turn Every YouTube Upload Into{" "}
                <span className="gradient-text">High-CTR Packaging &amp; Growth</span>
              </h1>
              <p className="hero-lead">
                StudioPulse AI v2 is <strong>launching soon</strong>. Join the launch list to get
                notified the moment public access opens &mdash; uniting 3-agent Gemini packaging,
                9:16 Shorts cutting, separate Shorts vs. Long analytics, and Best Upload Time
                predictions.
              </p>

              <div className="hero-waitlist-box">
                <p className="hero-waitlist-title">Get Notified When We Launch</p>
                <p className="hero-waitlist-sub">
                  Subscribe with your email to unlock day-one launch alerts and creator early access.
                </p>
                <WaitlistSubscribeForm compact source="hero-waitlist" />
              </div>

              <div className="secondary-access-row">
                <span className="secondary-access-label">Creator / Preview Access:</span>
                <a href={`${appBaseUrl}/register`} className="btn btn-secondary">
                  Sign Up
                </a>
                <a href={`${appBaseUrl}/login`} className="btn btn-secondary">
                  Sign In
                </a>
                <a href={`${appBaseUrl}/dashboard`} className="btn btn-secondary">
                  Launch App &rarr;
                </a>
                <a href="#tester" className="btn btn-secondary">
                  Live Title Demo
                </a>
              </div>

              <div className="hero-badges">
                <span className="hero-badge">✓ Launching Soon</span>
                <span className="hero-badge">✓ 00:00 Chapter Validation</span>
                <span className="hero-badge">✓ 9:16 Shorts Auto-Clipper</span>
                <span className="hero-badge">✓ AES-256-GCM BYOK Keys</span>
              </div>
            </div>

            <HeroPreviewToggle />
          </div>

          {/* Key Capabilities Strip */}
          <div className="container impact-strip">
            <div className="impact-grid">
              <div className="impact-card" data-reveal="">
                <div className="impact-value">3-Agent AI</div>
                <div className="impact-label">Extractor &rarr; Strategist &rarr; Critic over live SSE</div>
              </div>
              <div className="impact-card" data-reveal="">
                <div className="impact-value">60ch / 50ch</div>
                <div className="impact-label">Separate title rules for Long Videos vs. Shorts</div>
              </div>
              <div className="impact-card" data-reveal="">
                <div className="impact-value">9:16 Auto-Cut</div>
                <div className="impact-label">Single-moment &amp; Mix Short summary MP4 stitching</div>
              </div>
              <div className="impact-card" data-reveal="">
                <div className="impact-value">AES-256</div>
                <div className="impact-label">Encrypted BYOK Gemini vault + Redis cache</div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Modules */}
        <section id="features" className="section">
          <div className="container">
            <div className="section-header">
              <span className="section-kicker">Dedicated Views, Zero Clutter</span>
              <h2>Every YouTube Workflow Has Its Own Clean Workspace</h2>
              <p className="section-sub">
                StudioPulse separates your studio into focused routes so SEO packaging, Shorts
                cutting, upload timing, day-wise history, and thumbnail critique stay crystal clear.
              </p>
            </div>

            <div className="cards-grid">
              <article className="card" data-reveal="">
                <span className="card-badge">Studio Home</span>
                <h3>AI Video Publishing Kit</h3>
                <p>
                  Paste a YouTube URL, transcript, or audio/video clip to generate 5 ranked SEO
                  titles, 00:00-validated chapters, Shorts clip timestamps, and social hooks.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge emerald">Channel Analytics</span>
                <h3>Overview Graphs &amp; Growth Audit</h3>
                <p>
                  Inspect chronological view bars, Long vs. Shorts cumulative momentum, benchmark
                  lines, and AI-prioritized channel profile, banner, and keyword improvements.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge rose">Content Analytics</span>
                <h3>Separate Shorts &amp; Long Metrics</h3>
                <p>
                  Benchmark Long Videos (&le;60ch titles, SEO descriptions, watch time) independently
                  from YouTube Shorts (&le;50ch hooks, #shorts tags, like rate).
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge">Best Upload Time</span>
                <h3>Next Day &amp; Hour Predictor</h3>
                <p>
                  Scores weekdays and time windows in your timezone to pinpoint your highest-lift
                  next upload slot plus Unlisted prep lead time.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge pulse">Day-Wise Data</span>
                <h3>Calendar Date Log &amp; CSV Export</h3>
                <p>
                  Review exact calendar-date performance, stacked Long vs. Shorts views, rest days,
                  and export clean CSV reports with one click.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge pulse">Thumbnail &amp; Publish</span>
                <h3>Vision Critic &amp; Direct Push (Beta)</h3>
                <p>
                  Detect mobile thumbnail clutter and redundant title words with Gemini Vision,
                  generate new concepts, and push updates with one-click rollback.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge rose">Shorts Queue</span>
                <h3>9:16 Auto-Cutting &amp; Mix Shorts</h3>
                <p>
                  Automatically crop 9:16 MP4 Shorts with smooth 0.12s Mix fades and bold captions
                  from YouTube or local uploads, preview inline, and post directly.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge emerald">Live Stats &amp; Profile</span>
                <h3>Milestone Ranks &amp; Share Cards</h3>
                <p>
                  Track live subscriber, view, and revenue counters alongside creator milestone stamps
                  and exportable rank celebration cards.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge">Auto-Reply &amp; History</span>
                <h3>Privacy-Safe Comment Automation</h3>
                <p>
                  Reply to new public YouTube comments in your channel voice while skipping private
                  and unlisted videos, backed by a full activity history log.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Interactive Workflow Showcase */}
        <section id="showcase" className="section">
          <div className="container">
            <div className="section-header">
              <span className="section-kicker">Interactive Walkthrough</span>
              <h2>See Inside the StudioPulse Workspace</h2>
            </div>

            <WorkflowTabs appBaseUrl={appBaseUrl} />
          </div>
        </section>

        {/* Live Title Checker Demo */}
        <section id="tester" className="section">
          <div className="container">
            <TitleCheckerDemo appBaseUrl={appBaseUrl} />
          </div>
        </section>

        {/* Creator Use Cases */}
        <section id="creators" className="section">
          <div className="container">
            <div className="section-header">
              <span className="section-kicker">Who It Helps</span>
              <h2>Built for Channels Focused on Repeatable Growth</h2>
            </div>

            <div className="cards-grid">
              <article className="card" data-reveal="">
                <span className="card-badge">Gaming &amp; Esports</span>
                <h3>Turn Streams Into High-Retention Kits</h3>
                <p>
                  Extract clutch clip timestamps (<code>MM:SS - MM:SS</code>) for 9:16 Shorts, crisp
                  gamer-native titles, and weekend upload schedules in minutes.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge emerald">Tech &amp; Tutorials</span>
                <h3>Win Search With Validated Chapters</h3>
                <p>
                  Automatically enforce chronological 00:00 YouTube chapters, keyword-rich first two
                  lines, and Notion/Markdown documentation exports.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge pulse">Hybrid Long + Shorts</span>
                <h3>Bridge Shorts Reach to Full Episodes</h3>
                <p>
                  Monitor Long vs. Short upload cadence gaps, avoid skewed averages, and schedule
                  teaser Shorts on peak evenings after long-form releases.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* How It Helps Creators Gain More Engagement */}
        <section id="engagement" className="section">
          <div className="container">
            <div className="section-header">
              <span className="section-kicker">Audience &amp; Algorithm Growth</span>
              <h2>How StudioPulse AI Helps Creators Gain More Engagement</h2>
              <p className="section-sub">
                YouTube rewards videos that earn the click, hold viewer attention, spark comments, and
                publish when subscribers are online. StudioPulse optimizes every stage of that loop:
              </p>
            </div>

            <div className="cards-grid">
              <article className="card" data-reveal="">
                <span className="card-badge emerald">01 &bull; Click-Through Rate</span>
                <h3>Win More Clicks Without Mobile Truncation</h3>
                <p>
                  Gemini ranks 5 SEO titles against format cutoffs (&le;60ch Long, &le;50ch Shorts)
                  while the Vision Thumbnail Critic removes visual clutter and duplicate text so more
                  impressions convert into views.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge">02 &bull; Watch Time &amp; Retention</span>
                <h3>Keep Viewers Watching With Chapters &amp; Mix Shorts</h3>
                <p>
                  Programmatic <code>00:00</code> chapters guide viewers straight to high-value
                  segments and Google Search key moments, while 9:16 Mix Shorts turn long episodes into
                  discoverable vertical teasers.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge rose">03 &bull; Comment Velocity</span>
                <h3>Spark Conversations With Fast Comment Auto-Replies</h3>
                <p>
                  Turn on YouTube Comment Auto-Reply to answer new public comments promptly in your
                  channel&apos;s voice&mdash;encouraging back-and-forth threads and repeat viewers
                  while skipping private/unlisted videos.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge pulse">04 &bull; First-Hour Momentum</span>
                <h3>Publish When Your Audience Is Actually Active</h3>
                <p>
                  Best Upload Time analyzes your channel&apos;s historical lift by weekday and hour in
                  your local timezone&mdash;telling you when to upload Unlisted for HD processing and
                  when to go Public.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge">05 &bull; Repeatable Winners</span>
                <h3>Double Down on Formats That Drive Likes &amp; Shares</h3>
                <p>
                  Upload Comparison and Day-Wise Data reveal upload-gap drop-offs and side-by-side top
                  performers across Shorts and Long Videos so you replicate topics that earn likes.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="card-badge emerald">06 &bull; Risk-Free Testing</span>
                <h3>Iterate Live Titles &amp; Measure Before/After Lift</h3>
                <p>
                  Compare runs in the Version Diff Drawer, push sharper metadata via Direct Publish
                  (Beta), and track before/after view and like deltas with instant 1-click rollback.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Architecture & Security */}
        <section id="architecture" className="section">
          <div className="container">
            <div className="section-header">
              <span className="section-kicker">Production Engineering</span>
              <h2>Fast, Transparent &amp; Secure by Design</h2>
            </div>

            <div className="steps-grid">
              <article className="card" data-reveal="">
                <span className="step-num">01 / BYOK Encryption</span>
                <h3>AES-256-GCM Key Vault</h3>
                <p>
                  Creators can store their own Gemini API key encrypted at rest with random 12-byte
                  IVs, or start immediately on the configurable daily free quota.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="step-num">02 / Full-Stack Architecture</span>
                <h3>Java 21 + Next.js + Redux Toolkit</h3>
                <p>
                  Virtual-thread Spring Boot 3.4 API with PostgreSQL 16 (Supabase-ready), Redis 7
                  SHA-256 response caching, RTK client state, and Swagger OpenAPI docs.
                </p>
              </article>

              <article className="card" data-reveal="">
                <span className="step-num">03 / Session &amp; Privacy Safety</span>
                <h3>JWT Refresh, Privacy Guard &amp; Audit Log</h3>
                <p>
                  Automatic refresh token rotation on 401s, multi-tab logout sync, strict filtering of
                  private/unlisted videos, and a dedicated activity history log.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="section">
          <div className="container">
            <div className="section-header">
              <span className="section-kicker">FAQ</span>
              <h2>Common Questions</h2>
            </div>

            <FaqAccordion items={FAQ_ITEMS} />
          </div>
        </section>

        {/* Final Waitlist & CTA Banner */}
        <section id="waitlist" className="section">
          <div className="container">
            <div className="cta-banner">
              <div style={{ flex: "1 1 360px" }}>
                <span className="section-kicker">Launching Soon &bull; Priority Notifications</span>
                <h2>Get Notified as Soon as StudioPulse AI Launches</h2>
                <p className="section-sub">
                  Drop your email (and optionally your YouTube channel) to receive your invite the
                  moment public launch goes live. Already invited? Sign Up, Sign In, or Launch App below.
                </p>
                <div style={{ marginTop: "1rem" }}>
                  <WaitlistSubscribeForm source="footer-waitlist" />
                </div>
              </div>
              <div className="cta-actions">
                <a href={`${appBaseUrl}/register`} className="btn btn-secondary btn-lg">
                  Sign Up
                </a>
                <a href={`${appBaseUrl}/login`} className="btn btn-secondary btn-lg">
                  Sign In
                </a>
                <a href={`${appBaseUrl}/dashboard`} className="btn btn-primary btn-lg">
                  Launch App &rarr;
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-row">
          <div>
            <strong>StudioPulse AI v2</strong> &bull; YouTube Packaging &amp; Analytics Studio &bull;
            Developed by{" "}
            <a
              href="https://bishal-portfolio-chi.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="credit-link"
            >
              Bishal Kumar Shaw
            </a>
          </div>
          <nav className="footer-links" aria-label="StudioPulse workspace links">
            <a href={`${appBaseUrl}/dashboard`}>Launch Studio</a>
            <a href={`${appBaseUrl}/channel-analytics`}>Channel Analytics</a>
            <a href={`${appBaseUrl}/shorts-queue`}>Shorts Queue</a>
            <a href={`${appBaseUrl}/best-upload-time`}>Best Upload Time</a>
            <a href={`${appBaseUrl}/day-wise-data`}>Day-Wise Data</a>
            <a href={`${appBaseUrl}/live-stats`}>Live Stats</a>
            <a href="https://github.com/bkshaw1994/StudioPulse-AI" target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
          </nav>
        </div>
      </footer>
    </>
  );
}
