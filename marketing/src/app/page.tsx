import { WaitlistForm } from "@/components/WaitlistForm";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").trim();

const PAIN_POINTS = [
  {
    before: "Juggling 6 disconnected tools",
    after: "One AI Creator Studio",
    detail: "Replace separate clippers, thumbnail apps, analytics tabs, and reply spreadsheets.",
    icon: "layers",
  },
  {
    before: "10+ hours scrubbing timelines",
    after: "Auto-cut 9:16 Shorts & Reels",
    detail: "Extract viral moments from YouTube links or local .mp4/.mov files with kinetic captions.",
    icon: "movie_edit",
  },
  {
    before: "Guessing when to publish",
    after: "Data-backed Upload Windows",
    detail: "Pinpoint peak audience hours with day-wise performance and Long vs. Shorts splits.",
    icon: "schedule",
  },
];

const CORE_FEATURES = [
  {
    tag: "Shorts & Reels",
    title: "AI Shorts & Reels Director",
    description:
      "Auto-cut long YouTube videos or local .mp4/.mov files into 9:16 vertical clips with motion zoom, color pop, kinetic ASS captions, and direct Instagram Reels & YouTube Shorts publishing.",
    metric: "00:14.2 avg cut",
    icon: "auto_awesome_motion",
  },
  {
    tag: "Thumbnails",
    title: "Thumbnail Studio",
    description:
      "AI-powered thumbnail generation, A/B-ready concepts, and visual CTR critique before you hit publish.",
    metric: "+18.4% CTR",
    icon: "image",
  },
  {
    tag: "Analytics",
    title: "Channel & Video Analytics",
    description:
      "Deep day-wise performance, upload comparison, and localized Best Upload Time recommendations.",
    metric: "7:30 PM EST",
    icon: "monitoring",
  },
  {
    tag: "Live",
    title: "Live Stats & Broadcasts",
    description:
      "Real-time subscriber/view tracking, creator rank milestones, and live stream monitoring.",
    metric: "Live 1s sync",
    icon: "podcasts",
  },
  {
    tag: "Engagement",
    title: "Comment Auto-Reply",
    description:
      "AI-drafted, privacy-safe YouTube comment replies that match your creator voice and keep engagement high.",
    metric: "3x reply speed",
    icon: "forum",
  },
  {
    tag: "Privacy",
    title: "BYO Gemini Key",
    description:
      "Encrypted per-user Gemini API key support so creators stay in full control of their data and usage.",
    metric: "AES-256-GCM",
    icon: "shield_lock",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Connect YouTube & Instagram",
    description: "Link your channels via OAuth or drop in a local video file to sync your studio.",
  },
  {
    step: "02",
    title: "AI Cuts Shorts, Thumbnails & Replies",
    description: "Gemini + ffmpeg generate 9:16 clips, ranked titles, 00:00 chapters, and comment drafts.",
  },
  {
    step: "03",
    title: "Publish at Peak Upload Time",
    description: "Ship to YouTube Shorts and Instagram Reels at your highest-converting audience window.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col relative overflow-x-hidden bg-obsidian text-on-obsidian">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-96 opacity-25" aria-hidden="true">
        <div className="mx-auto max-w-5xl h-full bg-gradient-to-b from-violet-indigo/40 via-electric-coral/20 to-transparent blur-3xl" />
      </div>

      {/* Floating Capsule Navbar */}
      <header className="sticky top-0 z-40 px-gutter-md md:px-gutter-lg pt-gutter-md">
        <div className="max-w-6xl mx-auto rounded-full bg-surface-container/85 backdrop-blur-md border border-outline-variant px-gutter-md md:px-gutter-lg py-3 flex items-center justify-between gap-gutter-md">
          <a href="#top" className="flex items-center gap-gutter-sm shrink-0 rounded-full">
            <span className="w-8 h-8 rounded-full bg-electric-coral flex items-center justify-center text-on-electric-coral">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                graphic_eq
              </span>
            </span>
            <span className="font-title text-[16px] font-semibold text-on-obsidian tracking-tight">
              StudioPulse AI
            </span>
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-gutter-lg">
            <a href="#features" className="text-[14px] font-semibold text-on-surface-variant hover:text-on-obsidian transition-colors">
              Features
            </a>
            <a href="#workflow" className="text-[14px] font-semibold text-on-surface-variant hover:text-on-obsidian transition-colors">
              Workflow
            </a>
            <a href="#analytics" className="text-[14px] font-semibold text-on-surface-variant hover:text-on-obsidian transition-colors">
              Analytics
            </a>
            <a href="#waitlist" className="text-[14px] font-semibold text-on-surface-variant hover:text-on-obsidian transition-colors">
              Waitlist
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-gutter-sm shrink-0">
            <a
              href={APP_URL}
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-2 rounded-full bg-violet-indigo text-on-violet-indigo text-[14px] font-semibold hover:opacity-90 transition-opacity"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                bolt
              </span>
              <span>Launch App</span>
            </a>
            <a
              href="#waitlist"
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-2 rounded-full bg-electric-coral text-on-electric-coral text-[14px] font-semibold hover:opacity-90 transition-opacity"
            >
              <span>Join Waitlist</span>
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="px-gutter-md md:px-gutter-lg pt-section-sm md:pt-section-lg pb-section-sm md:pb-section-lg">
          <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
            <div className="lg:col-span-6 flex flex-col items-start gap-gutter-lg">
              <span
                role="status"
                className="inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-electric-coral-soft text-on-electric-coral-soft border border-electric-coral/30 text-[12px] font-medium"
              >
                <span className="w-2 h-2 rounded-full bg-electric-coral" aria-hidden="true" />
                <span>Built for YouTube, Shorts &amp; Instagram Reels</span>
              </span>

              <h1 className="font-display text-[36px] leading-[42px] md:text-[56px] md:leading-[62px] font-bold tracking-[-0.02em] text-on-obsidian">
                Turn One Video Into Viral Shorts, Thumbnails &amp; Growth — Automatically
              </h1>

              <p className="text-[18px] leading-[28px] text-on-surface-variant max-w-prose">
                Stop losing 10 hours a week scrubbing timelines, designing thumbnails, and guessing upload windows.
                StudioPulse AI turns your long-form YouTube videos or raw clips into ready-to-publish 9:16 Shorts,
                Reels, A/B thumbnails, and audience replies in one dark-mode studio.
              </p>

              <div className="flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
                <a
                  href="#waitlist"
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3.5 rounded-full bg-electric-coral text-on-electric-coral text-[14px] font-semibold hover:opacity-90 transition-opacity"
                >
                  <span>Join Creator Waitlist</span>
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    arrow_forward
                  </span>
                </a>
                <a
                  href="#features"
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3.5 rounded-full bg-surface-container-high border border-outline-variant text-on-obsidian text-[14px] font-semibold hover:border-outline transition-colors"
                >
                  <span>Explore Studio</span>
                </a>
              </div>
            </div>

            {/* Live Studio Console Mockup */}
            <div id="analytics" className="lg:col-span-6 rounded-[20px] bg-surface border border-outline-variant p-5 shadow-2xl">
              <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-outline-variant">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-electric-coral" />
                  <span className="text-[14px] font-semibold">Creator Studio Console</span>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-violet-indigo-soft text-on-violet-indigo-soft font-mono text-[12px] font-medium">
                  9:16 Shorts Director
                </span>
              </div>

              <div className="grid gap-3.5">
                <div className="grid grid-cols-12 gap-3">
                  <div className="col-span-5 rounded-[12px] overflow-hidden border border-outline-variant bg-surface-container-low relative aspect-[9/14]">
                    <img
                      src="/images/short_editor_frame.jpg"
                      alt="9:16 AI Short Editor Frame"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-obsidian/80 backdrop-blur-sm font-mono text-[11px] text-on-obsidian border border-outline-variant">
                      00:14.2 · 9:16
                    </span>
                  </div>
                  <div className="col-span-7 flex flex-col gap-3">
                    <div className="rounded-[12px] overflow-hidden border border-outline-variant bg-surface-container-low relative aspect-video">
                      <img
                        src="/images/ai_thumbnail_preview.jpg"
                        alt="AI Thumbnail Studio Preview"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-success/90 text-obsidian font-mono text-[11px] font-semibold">
                        +18.4% CTR
                      </span>
                    </div>
                    <div className="rounded-[12px] bg-surface-container-low border border-outline-variant p-3.5 flex items-center justify-between">
                      <div>
                        <div className="text-[11px] text-on-surface-variant">Best Upload Window</div>
                        <div className="font-mono text-[15px] font-semibold tabular-nums">Today · 7:30 PM EST</div>
                      </div>
                      <span className="material-symbols-outlined text-[20px] text-electric-coral" aria-hidden="true">
                        schedule
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rounded-[12px] bg-surface-container-low border border-outline-variant p-4 grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[12px] text-on-surface-variant">Shorts Queue</div>
                    <div className="font-mono text-[18px] font-semibold tabular-nums">4 Clips Ready</div>
                  </div>
                  <div>
                    <div className="text-[12px] text-on-surface-variant">Auto-Replies</div>
                    <div className="font-mono text-[18px] font-semibold tabular-nums">28 Drafted</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pain Points -> Solution Strip */}
        <section className="px-gutter-md md:px-gutter-lg pb-section-sm md:pb-section-lg">
          <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
            {PAIN_POINTS.map((item) => (
              <div key={item.after} className="rounded-[16px] bg-surface-container border border-outline-variant p-6 hover:border-outline transition-colors">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-mono text-[12px] text-on-electric-coral-soft">{item.before} →</span>
                  <span className="material-symbols-outlined text-[20px] text-electric-coral" aria-hidden="true">
                    {item.icon}
                  </span>
                </div>
                <h3 className="font-display text-[22px] leading-[28px] font-semibold mb-2">{item.after}</h3>
                <p className="text-[15px] leading-[24px] text-on-surface-variant">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Core Features Grid */}
        <section id="features" className="px-gutter-md md:px-gutter-lg py-section-sm md:py-section-lg">
          <div className="max-w-6xl mx-auto">
            <div className="mb-10 max-w-2xl">
              <h2 className="font-display text-[28px] leading-[34px] md:text-[40px] md:leading-[46px] font-bold tracking-[-0.02em] mb-3">
                Everything a modern creator needs in one studio
              </h2>
              <p className="text-[18px] leading-[28px] text-on-surface-variant">
                Built for YouTubers, Shorts &amp; Reels creators, and solo media brands.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
              {CORE_FEATURES.map((feature) => (
                <article
                  key={feature.title}
                  className="rounded-[16px] bg-surface-container border border-outline-variant p-6 hover:border-outline transition-colors flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3.5">
                      <span className="px-2.5 py-1 rounded-full bg-violet-indigo-soft text-on-violet-indigo-soft text-[12px] font-semibold">
                        {feature.tag}
                      </span>
                      <span className="font-mono text-[12px] text-on-surface-variant tabular-nums">{feature.metric}</span>
                    </div>
                    <div className="flex items-center gap-2.5 mb-2">
                      <span className="material-symbols-outlined text-[20px] text-electric-coral" aria-hidden="true">
                        {feature.icon}
                      </span>
                      <h3 className="font-display text-[22px] leading-[28px] font-semibold">{feature.title}</h3>
                    </div>
                    <p className="text-[15px] leading-[24px] text-on-surface-variant">{feature.description}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3-Step Creator Workflow */}
        <section id="workflow" className="px-gutter-md md:px-gutter-lg py-section-sm md:py-section-lg">
          <div className="max-w-6xl mx-auto">
            <div className="mb-10 max-w-2xl">
              <h2 className="font-display text-[28px] leading-[34px] md:text-[40px] md:leading-[46px] font-bold tracking-[-0.02em] mb-3">
                From raw video to viral Short in 3 steps
              </h2>
              <p className="text-[18px] leading-[28px] text-on-surface-variant">
                No complex timelines. Connect your channel, let AI package it, and publish at peak reach.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
              {WORKFLOW_STEPS.map((item) => (
                <div key={item.step} className="rounded-[16px] bg-surface-container border border-outline-variant p-6">
                  <div className="font-mono text-[14px] text-electric-coral mb-3">STEP {item.step}</div>
                  <h3 className="font-display text-[22px] leading-[28px] font-semibold mb-2">{item.title}</h3>
                  <p className="text-[15px] leading-[24px] text-on-surface-variant">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Waitlist Section */}
        <section id="waitlist" className="px-gutter-md md:px-gutter-lg py-section-sm md:py-section-lg">
          <div className="max-w-3xl mx-auto rounded-[20px] bg-surface border border-outline-variant p-8 md:p-10">
            <div className="text-center mb-7">
              <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-electric-coral-soft text-on-electric-coral-soft border border-electric-coral/30 text-[12px] font-medium mb-3.5">
                <span className="w-2 h-2 rounded-full bg-electric-coral" aria-hidden="true" />
                <span>Early Access</span>
              </span>
              <h2 className="font-display text-[28px] leading-[34px] md:text-[40px] md:leading-[46px] font-bold tracking-[-0.02em] mb-2.5">
                Get Early Access to StudioPulse AI
              </h2>
              <p className="text-[15px] leading-[24px] text-on-surface-variant">
                Join YouTube &amp; Instagram creators automating Shorts, thumbnails, and upload timing.
              </p>
            </div>

            <WaitlistForm />
          </div>
        </section>
      </main>

      <footer className="border-t border-outline-variant bg-surface px-gutter-md md:px-gutter-lg py-10">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="w-8 h-8 rounded-full bg-electric-coral flex items-center justify-center text-on-electric-coral">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                graphic_eq
              </span>
            </span>
            <span className="font-semibold">StudioPulse AI</span>
            <span className="text-on-surface-variant" aria-hidden="true">·</span>
            <p className="text-[13px] text-on-surface-variant">
              Developed by{" "}
              <a
                href="https://bishal-portfolio-chi.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-on-obsidian underline decoration-electric-coral/60 underline-offset-4 hover:text-electric-coral transition-colors"
              >
                Bishal
              </a>{" "}
              with ❤️
            </p>
          </div>
          <p className="text-[13px] text-on-surface-variant">Built for YouTube &amp; Instagram content creators.</p>
        </div>
      </footer>
    </div>
  );
}
