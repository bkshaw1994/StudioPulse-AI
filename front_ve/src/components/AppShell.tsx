"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

const NAV_GROUPS = [
  {
    label: "Create",
    items: [
      { href: "/", label: "Dashboard", icon: "dashboard" },
      { href: "/shorts-queue", label: "Shorts Queue", icon: "movie_edit" },
      { href: "/thumbnail-studio", label: "Thumbnail Studio", icon: "image" },
      { href: "/youtube-publish", label: "YouTube Publish", icon: "publish" },
    ],
  },
  {
    label: "Analytics",
    items: [
      { href: "/analytics", label: "Channel & Video", icon: "monitoring" },
      { href: "/day-wise", label: "Day-Wise & Best Time", icon: "schedule" },
      { href: "/upload-comparison", label: "Upload Comparison", icon: "compare_arrows" },
    ],
  },
  {
    label: "Live & Engage",
    items: [
      { href: "/live-stats", label: "Live Stats & Broadcasts", icon: "podcasts" },
      { href: "/comment-auto-reply", label: "Comment Auto-Reply", icon: "forum" },
    ],
  },
  {
    label: "Workspace",
    items: [
      { href: "/projects", label: "Projects & History", icon: "folder_open" },
      { href: "/settings", label: "Profile & Settings", icon: "settings" },
      { href: "/auth", label: "Login & Register", icon: "login" },
    ],
  },
];

export function AppShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [platform, setPlatform] = useState<"YouTube" | "Instagram Reels">("YouTube");

  return (
    <div className="min-h-screen flex bg-obsidian text-on-obsidian">
      {/* Collapsible Left Sidebar */}
      <aside
        className={`${
          collapsed ? "w-[76px]" : "w-[260px]"
        } shrink-0 border-r border-outline-variant bg-surface flex flex-col transition-all duration-200`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-outline-variant">
          <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
            <span className="w-8 h-8 rounded-full bg-electric-coral text-on-electric-coral flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]">graphic_eq</span>
            </span>
            {!collapsed && <span className="font-semibold tracking-tight truncate">StudioPulse AI</span>}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label="Toggle sidebar"
            className="w-8 h-8 rounded-lg hover:bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-obsidian cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">
              {collapsed ? "chevron_right" : "chevron_left"}
            </span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <div className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                  {group.label}
                </div>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={item.label}
                      className={`flex items-center gap-3 px-2.5 py-2 rounded-[10px] text-[14px] font-medium transition-colors ${
                        active
                          ? "bg-electric-coral-soft text-on-electric-coral-soft border border-electric-coral/30"
                          : "text-on-surface-variant hover:text-on-obsidian hover:bg-surface-container"
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px] shrink-0">{item.icon}</span>
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Bar */}
        <header className="h-16 px-6 border-b border-outline-variant bg-surface/80 backdrop-blur-md flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="min-w-0">
            <h1 className="font-display text-[22px] font-bold leading-tight truncate">{title}</h1>
            {subtitle && <p className="text-[12px] text-on-surface-variant truncate">{subtitle}</p>}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Channel Switcher */}
            <div className="hidden sm:flex items-center rounded-full bg-surface-container border border-outline-variant p-1">
              {(["YouTube", "Instagram Reels"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlatform(p)}
                  className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                    platform === p
                      ? "bg-violet-indigo text-on-violet-indigo"
                      : "text-on-surface-variant hover:text-on-obsidian"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Live Sync Badge */}
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container border border-outline-variant font-mono text-[12px] text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Live Sync
            </span>

            {/* + New Short / Project */}
            <Link
              href="/shorts-queue"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-electric-coral text-on-electric-coral text-[13px] font-semibold hover:opacity-90 transition-opacity"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              <span className="hidden sm:inline">New Short / Project</span>
            </Link>

            {/* Creator Avatar */}
            <Link
              href="/settings"
              aria-label="Creator profile"
              className="w-9 h-9 rounded-full bg-violet-indigo-soft border border-violet-indigo/40 flex items-center justify-center font-semibold text-[13px] text-on-violet-indigo-soft"
            >
              BS
            </Link>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
