import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StudioPulse AI v2 — Creator Content & SEO Workspace",
  description:
    "AI-powered YouTube & editorial publishing kits, Vision thumbnail critic, and surgical SEO regeneration powered by Google Gemini.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dusk" suppressHydrationWarning>
      <body className="min-h-screen bg-studio-bg text-studio-ink antialiased selection:bg-studio-accent/25 selection:text-studio-ink">
        {children}
      </body>
    </html>
  );
}
