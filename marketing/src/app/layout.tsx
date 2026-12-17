import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";

export const dynamic = "force-dynamic";

function resolveSiteUrl(): string {
  let raw = (process.env.NEXT_PUBLIC_MARKETING_URL || "https://studiopulse-ai.vercel.app").trim();
  while (raw.endsWith("/")) {
    raw = raw.slice(0, -1);
  }
  return raw;
}

const SITE_URL = resolveSiteUrl();
const DEFAULT_APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").trim();

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0f172a" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "StudioPulse AI v2 — YouTube SEO, Shorts Clipper & Upload Time Optimizer",
  description:
    "Grow faster on YouTube with StudioPulse AI v2: 3-step Gemini packaging, 9:16 Shorts auto-cutting, separate Shorts vs. Long analytics, Best Upload Time predictor, Thumbnail Critic, and Comment Auto-Reply.",
  keywords: [
    "YouTube SEO tool",
    "AI YouTube title generator",
    "YouTube Shorts analytics",
    "YouTube Shorts clipper",
    "best time to upload YouTube",
    "thumbnail CTR critic",
    "YouTube chapters generator",
    "YouTube comment auto reply",
    "StudioPulse AI",
  ],
  authors: [{ name: "Bishal Kumar Shaw", url: "https://bishal-portfolio-chi.vercel.app/" }],
  applicationName: "StudioPulse AI v2",
  referrer: "strict-origin-when-cross-origin",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  alternates: {
    canonical: `${SITE_URL}/`,
  },
  manifest: "/site.webmanifest",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/favicon.svg" }],
  },
  openGraph: {
    locale: "en_US",
    siteName: "StudioPulse AI",
    title: "StudioPulse AI v2 — Package Every YouTube Video for Clicks, Retention & Reach",
    description:
      "3-step Gemini packaging studio, 9:16 Shorts auto-clipper, separate Long vs. Shorts analytics, localized Best Upload Time advisor, Day-Wise logs, and OAuth Direct Publish.",
    type: "website",
    url: `${SITE_URL}/`,
    images: [
      {
        url: `${SITE_URL}/og-preview.svg`,
        width: 1200,
        height: 630,
        alt: "StudioPulse AI v2 YouTube SEO, Shorts Analytics, and Upload Timing Dashboard Preview",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "StudioPulse AI v2 — YouTube SEO, Shorts Clipper & Upload Time Optimizer",
    description:
      "Generate ranked YouTube titles, 00:00 chapters, 9:16 Shorts clips, separate Long vs. Shorts analytics, and optimal upload schedules with Google Gemini.",
    images: [`${SITE_URL}/og-preview.svg`],
  },
  other: {
    "studiopulse-app-url": DEFAULT_APP_URL,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const themeCookie = cookieStore.get("studiopulse_marketing_theme_v3")?.value;
  const initialTheme = themeCookie === "dusk" ? "dusk" : "paper";

  return (
    <html lang="en" data-theme={initialTheme} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
