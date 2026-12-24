import type { Metadata, Viewport } from "next";
import { Afacad_Flux, Instrument_Sans, Spline_Sans_Mono } from "next/font/google";
import "./globals.css";

const afacadFlux = Afacad_Flux({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "swap",
});

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
  display: "swap",
});

const splineSansMono = Spline_Sans_Mono({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#09090B",
};

export const metadata: Metadata = {
  title: "StudioPulse AI — AI Growth & Production Studio for Creators",
  description:
    "Turn one video into viral Shorts, thumbnails, and growth automatically. Built for YouTube, Shorts & Instagram Reels creators.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${afacadFlux.variable} ${instrumentSans.variable} ${splineSansMono.variable} scroll-smooth`}
    >
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block"
          rel="stylesheet"
        />
      </head>
      <body className="bg-obsidian text-on-obsidian font-body antialiased selection:bg-electric-coral selection:text-on-electric-coral">
        {children}
      </body>
    </html>
  );
}
