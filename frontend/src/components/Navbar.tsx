"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Cpu,
  Film,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Moon,
  Send,
  Settings,
  Sparkles,
  Sun,
  User as UserIcon,
} from "lucide-react";
import { setStoredToken } from "@/lib/api";
import { UserSummary } from "@/types/api";

interface NavbarProps {
  user: UserSummary | null;
  aiConfigured?: boolean;
}

const THEME_KEY = "studiopulse_theme";

export function Navbar({ user, aiConfigured }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [theme, setTheme] = useState<"dusk" | "paper">("dusk");

  useEffect(() => {
    const saved = window.localStorage.getItem(THEME_KEY);
    const initial = saved === "paper" ? "paper" : "dusk";
    setTheme(initial);
    document.documentElement.setAttribute("data-theme", initial);
  }, []);

  const toggleTheme = () => {
    const next = theme === "dusk" ? "paper" : "dusk";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    window.localStorage.setItem(THEME_KEY, next);
  };

  const handleLogout = () => {
    setStoredToken(null);
    router.push("/login");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-studio-border bg-studio-surface/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-studio-accent text-studio-accent-ink shadow-sm">
              <Sparkles className="h-4 w-4" />
            </div>
            <span className="font-bold tracking-tight text-studio-ink">StudioPulse AI</span>
            <span className="hidden sm:inline-flex rounded-full border border-studio-accent/35 bg-studio-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-studio-accent">
              v2
            </span>
          </Link>

          <nav className="flex items-center gap-1 overflow-x-auto">
            <Link
              href="/dashboard"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                pathname === "/dashboard" || pathname.startsWith("/projects")
                  ? "bg-studio-elevated text-studio-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Channel Studio
            </Link>
            <Link
              href="/channel-analytics"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                pathname === "/channel-analytics"
                  ? "bg-studio-elevated text-studio-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5 text-studio-emerald" />
              Channel Analytics
            </Link>
            <Link
              href="/video-analytics"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                pathname === "/video-analytics" || pathname.startsWith("/videos")
                  ? "bg-studio-elevated text-studio-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <Film className="h-3.5 w-3.5 text-studio-accent" />
              Content Analytics
            </Link>
            <Link
              href="/thumbnail-studio"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                pathname === "/thumbnail-studio"
                  ? "bg-studio-elevated text-studio-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5 text-studio-pulse" />
              Thumbnail Studio
            </Link>
            <Link
              href="/youtube-publish"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                pathname === "/youtube-publish"
                  ? "bg-studio-elevated text-studio-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <Send className="h-3.5 w-3.5 text-studio-amber" />
              <span>Direct Publish</span>
              <span className="rounded bg-studio-amber/20 border border-studio-amber/40 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-studio-amber">
                BETA
              </span>
            </Link>
            <Link
              href="/settings"
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                pathname === "/settings"
                  ? "bg-studio-elevated text-studio-ink"
                  : "text-studio-muted hover:text-studio-ink"
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              BYOK &amp; Quota
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {aiConfigured !== undefined && (
            <div
              className={`hidden md:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                aiConfigured
                  ? "border-studio-emerald/35 bg-studio-emerald/10 text-studio-emerald"
                  : "border-studio-amber/35 bg-studio-amber/10 text-studio-amber"
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              {aiConfigured ? "Gemini Ready" : "Add Key in Settings"}
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === "dusk" ? "Switch to Warm Paper theme" : "Switch to Soft Dusk theme"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs font-medium text-studio-muted transition hover:border-studio-accent/50 hover:text-studio-ink"
          >
            {theme === "dusk" ? (
              <>
                <Sun className="h-3.5 w-3.5 text-studio-amber" />
                <span className="hidden lg:inline">Warm Paper</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-studio-pulse" />
                <span className="hidden lg:inline">Soft Dusk</span>
              </>
            )}
          </button>

          {user && (
            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-studio-border bg-studio-bg px-3 py-1.5">
              <UserIcon className="h-3.5 w-3.5 text-studio-accent" />
              <span className="max-w-[140px] truncate text-xs font-medium text-studio-ink">
                {user.fullName || user.email}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-elevated px-3 py-1.5 text-xs font-medium text-studio-muted transition hover:border-studio-rose/50 hover:text-studio-rose"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
