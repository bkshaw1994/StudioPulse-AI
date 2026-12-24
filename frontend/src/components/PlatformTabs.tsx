"use client";

import type { ReactNode } from "react";
import { Tab, TabList, TabPanel, Tabs } from "react-tabs";
import { Instagram, Tv } from "lucide-react";
import type { CreatorPlatform } from "@/lib/platformConfig";

interface PlatformTabsProps {
  platform: CreatorPlatform;
  onChange: (platform: CreatorPlatform) => void;
  youtubeBadge?: string | null;
  instagramBadge?: string | null;
  rightSlot?: ReactNode;
  youtubePanel: ReactNode;
  instagramPanel: ReactNode;
}

export function PlatformTabs({
  platform,
  onChange,
  youtubeBadge,
  instagramBadge,
  rightSlot,
  youtubePanel,
  instagramPanel,
}: Readonly<PlatformTabsProps>) {
  const selectedIndex = platform === "instagram" ? 1 : 0;

  return (
    <Tabs
      selectedIndex={selectedIndex}
      onSelect={(index) => onChange(index === 1 ? "instagram" : "youtube")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-studio-border bg-studio-surface p-1.5">
        <TabList className="flex flex-wrap items-center gap-1.5">
          <Tab
            className="inline-flex items-center gap-2 rounded-xl border border-transparent px-4 py-2 text-xs font-semibold text-studio-muted hover:text-studio-ink cursor-pointer outline-none transition"
            selectedClassName="!border-studio-accent/45 !bg-studio-accent/15 !text-studio-ink shadow-xs"
          >
            <Tv className="h-4 w-4 text-studio-accent shrink-0" />
            <span>YouTube</span>
            {youtubeBadge && (
              <span className="rounded-full bg-studio-bg px-2 py-0.5 text-[10px] font-mono text-studio-muted">
                {youtubeBadge}
              </span>
            )}
          </Tab>
          <Tab
            className="inline-flex items-center gap-2 rounded-xl border border-transparent px-4 py-2 text-xs font-semibold text-studio-muted hover:text-studio-ink cursor-pointer outline-none transition"
            selectedClassName="!border-fuchsia-500/45 !bg-fuchsia-500/15 !text-fuchsia-200 shadow-xs"
          >
            <Instagram className="h-4 w-4 text-fuchsia-400 shrink-0" />
            <span>Instagram</span>
            {instagramBadge && (
              <span className="rounded-full bg-studio-bg px-2 py-0.5 text-[10px] font-mono text-fuchsia-300">
                {instagramBadge}
              </span>
            )}
          </Tab>
        </TabList>

        {rightSlot && <div className="flex flex-wrap items-center gap-2 pr-1">{rightSlot}</div>}
      </div>

      <TabPanel className="hidden" selectedClassName="!block space-y-5 pt-5">
        {youtubePanel}
      </TabPanel>
      <TabPanel className="hidden" selectedClassName="!block space-y-5 pt-5">
        {instagramPanel}
      </TabPanel>
    </Tabs>
  );
}
