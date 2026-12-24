"use client";

import Link from "next/link";
import { ArrowRight, Instagram, Tv } from "lucide-react";
import { getPlatformUiMeta, type CreatorPlatform } from "@/lib/platformConfig";

interface PlatformConnectPromptProps {
  platform: CreatorPlatform;
  featureName?: string;
}

export function PlatformConnectPrompt({
  platform,
  featureName,
}: Readonly<PlatformConnectPromptProps>) {
  const meta = getPlatformUiMeta(platform);
  const isInstagram = platform === "instagram";

  return (
    <div
      className={`rounded-2xl border border-dashed bg-studio-surface p-8 sm:p-10 text-center space-y-3 ${
        isInstagram ? "border-fuchsia-500/40" : "border-studio-border"
      }`}
    >
      {isInstagram ? (
        <Instagram className="h-8 w-8 text-fuchsia-400 mx-auto" />
      ) : (
        <Tv className="h-8 w-8 text-studio-accent mx-auto" />
      )}
      <h2 className="text-base font-bold text-studio-ink">{meta.emptyTitle}</h2>
      <p className="text-xs text-studio-muted max-w-md mx-auto leading-relaxed">
        {featureName
          ? `Link your ${meta.platformName} account to view ${featureName}. ${meta.beginnerTip}`
          : meta.emptyDescription}
      </p>
      <Link
        href={meta.connectHref}
        className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition hover:opacity-90 ${
          isInstagram
            ? "bg-fuchsia-600 text-white"
            : "bg-studio-accent text-studio-accent-ink"
        }`}
      >
        {isInstagram ? <Instagram className="h-3.5 w-3.5" /> : <Tv className="h-3.5 w-3.5" />}
        <span>{meta.connectButtonLabel}</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
