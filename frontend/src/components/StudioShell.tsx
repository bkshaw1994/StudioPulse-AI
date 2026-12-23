"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Award,
  BarChart3,
  Calendar,
  Clock,
  Cpu,
  Film,
  GitCompare,
  HelpCircle,
  History as HistoryIcon,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  Scissors,
  Send,
  Settings,
  Sparkles,
  Sun,
  User as UserIcon,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { computeCreatorRankSummary } from "@/lib/creatorRank";
import {
  AUTO_REFRESH_INTERVAL_STORAGE_KEY,
  AUTO_REFRESH_STORAGE_KEY,
  DEFAULT_AUTO_REFRESH_SECONDS,
  formatAutoRefreshCountdown,
  readAutoRefreshPrefs,
  requestAutoRefresh,
  subscribeToAutoRefresh,
  subscribeToAutoRefreshPrefs,
  writeAutoRefreshPrefs,
} from "@/lib/autoRefresh";
import { useAutoRefreshRequest } from "@/hooks/useAutoRefreshRequest";
import { SessionIdleGuard } from "@/components/SessionIdleGuard";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  hydrateUiPrefs,
  toggleSidebarCollapsed as toggleSidebarCollapsedAction,
  toggleTheme as toggleThemeAction,
} from "@/store/uiSlice";
import {
  bootstrapWorkspace,
  clearWorkspaceState,
  refreshChannelSnapshot,
} from "@/store/workspaceSlice";
import { UserSummary } from "@/types/api";

interface StudioShellProps {
  user: UserSummary | null;
  aiConfigured?: boolean;
  pageTitle?: string;
  pageSubtitle?: string;
  backHref?: string;
  backLabel?: string;
  headerActions?: ReactNode;
  onOpenTutorial?: () => void;
  splitScroll?: boolean;
  children: ReactNode;
}

interface NavItem {
  label: string;
  href: string;
  icon: ReactNode;
  badge?: string;
  isActive: (pathname: string) => boolean;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

const THEME_KEY = "studiopulse_theme";
const SIDEBAR_COLLAPSED_KEY = "studiopulse_sidebar_collapsed";
const TIMEZONE_KEY = "studiopulse_timezone";

const NAV_GROUPS: NavGroup[] = [
  {
    heading: "Studio",
    items: [
      {
        label: "Channel Studio",
        href: "/dashboard",
        icon: <LayoutDashboard className="h-4 w-4 shrink-0" />,
        isActive: (p) => p === "/dashboard" || p.startsWith("/projects"),
      },
    ],
  },
  {
    heading: "Analytics & Growth",
    items: [
      {
        label: "Channel Analytics",
        href: "/channel-analytics",
        icon: <BarChart3 className="h-4 w-4 shrink-0 text-studio-emerald" />,
        isActive: (p) => p === "/channel-analytics",
      },
      {
        label: "Live Stats",
        href: "/live-stats",
        icon: <Radio className="h-4 w-4 shrink-0 text-studio-emerald" />,
        isActive: (p) => p === "/live-stats",
      },
      {
        label: "Live Broadcasts",
        href: "/live-broadcasts",
        icon: <Sparkles className="h-4 w-4 shrink-0 text-studio-rose" />,
        isActive: (p) => p === "/live-broadcasts",
      },
      {
        label: "Content Analytics",
        href: "/video-analytics",
        icon: <Film className="h-4 w-4 shrink-0 text-studio-accent" />,
        isActive: (p) => p === "/video-analytics" || p.startsWith("/videos"),
      },
      {
        label: "Upload & Top Compare",
        href: "/upload-comparison",
        icon: <GitCompare className="h-4 w-4 shrink-0 text-studio-pulse" />,
        isActive: (p) => p === "/upload-comparison",
      },
      {
        label: "Best Upload Time",
        href: "/best-upload-time",
        icon: <Clock className="h-4 w-4 shrink-0 text-studio-amber" />,
        isActive: (p) => p === "/best-upload-time",
      },
      {
        label: "Day-Wise Data",
        href: "/day-wise-data",
        icon: <Calendar className="h-4 w-4 shrink-0 text-studio-pulse" />,
        isActive: (p) => p === "/day-wise-data",
      },
    ],
  },
  {
    heading: "Creative & Publishing",
    items: [
      {
        label: "Shorts Queue",
        href: "/shorts-queue",
        icon: <Scissors className="h-4 w-4 shrink-0 text-studio-rose" />,
        isActive: (p) => p === "/shorts-queue",
      },
      {
        label: "Thumbnail Studio",
        href: "/thumbnail-studio",
        icon: <ImageIcon className="h-4 w-4 shrink-0 text-studio-pulse" />,
        isActive: (p) => p === "/thumbnail-studio",
      },
      {
        label: "Direct Publish",
        href: "/youtube-publish",
        icon: <Send className="h-4 w-4 shrink-0 text-studio-amber" />,
        badge: "BETA",
        isActive: (p) => p === "/youtube-publish",
      },
      {
        label: "Comment Auto-Reply",
        href: "/comment-auto-reply",
        icon: <MessageCircle className="h-4 w-4 shrink-0 text-studio-emerald" />,
        isActive: (p) => p === "/comment-auto-reply",
      },
    ],
  },
  {
    heading: "System",
    items: [
      {
        label: "Profile & Milestones",
        href: "/profile",
        icon: <Award className="h-4 w-4 shrink-0 text-studio-amber" />,
        isActive: (p) => p === "/profile",
      },
      {
        label: "History",
        href: "/history",
        icon: <HistoryIcon className="h-4 w-4 shrink-0 text-studio-pulse" />,
        isActive: (p) => p === "/history",
      },
      {
        label: "BYOK & Quota",
        href: "/settings",
        icon: <Settings className="h-4 w-4 shrink-0" />,
        isActive: (p) => p === "/settings",
      },
    ],
  },
];

export function StudioShell({
  user,
  aiConfigured,
  pageTitle,
  pageSubtitle,
  backHref,
  backLabel,
  headerActions,
  onOpenTutorial,
  splitScroll = false,
  children,
}: StudioShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const dispatch = useAppDispatch();

  const theme = useAppSelector((s) => s.ui.theme);
  const collapsed = useAppSelector((s) => s.ui.sidebarCollapsed);
  const uiHydrated = useAppSelector((s) => s.ui.hydrated);
  const reduxUser = useAppSelector((s) => s.workspace.user);
  const reduxAiStatus = useAppSelector((s) => s.workspace.aiStatus);
  const reduxSnapshot = useAppSelector((s) => s.workspace.snapshot);
  const reduxLoadingBootstrap = useAppSelector((s) => s.workspace.loadingBootstrap);
  const reduxLoadingSnapshot = useAppSelector((s) => s.workspace.loadingSnapshot);

  const effectiveUser = user ?? reduxUser;
  const effectiveAiConfigured = aiConfigured ?? reduxAiStatus?.configured;
  const rankSummary = computeCreatorRankSummary(reduxSnapshot);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(false);
  const [autoRefreshSeconds, setAutoRefreshSeconds] = useState(DEFAULT_AUTO_REFRESH_SECONDS);
  const [secondsRemaining, setSecondsRemaining] = useState(DEFAULT_AUTO_REFRESH_SECONDS);
  const [autoRefreshPrefsLoaded, setAutoRefreshPrefsLoaded] = useState(false);
  const secondsRemainingRef = useRef(DEFAULT_AUTO_REFRESH_SECONDS);
  const snapshotRefreshInFlightRef = useRef(false);

  useAutoRefreshRequest(async (source) => {
    if (!effectiveUser || reduxLoadingBootstrap) return;
    const result = await dispatch(bootstrapWorkspace({ force: true }));
    if (!bootstrapWorkspace.fulfilled.match(result)) return;

    const channel = result.payload.channel;
    if (!channel?.youtubeUrl || reduxLoadingSnapshot || snapshotRefreshInFlightRef.current) return;
    snapshotRefreshInFlightRef.current = true;
    try {
      await dispatch(
        refreshChannelSnapshot({
          projectId: channel.id,
          youtubeUrl: channel.youtubeUrl,
          force: true,
          silent: source === "automatic",
        })
      );
    } finally {
      snapshotRefreshInFlightRef.current = false;
    }
  });

  useEffect(() => {
    const initial = readAutoRefreshPrefs(window.localStorage);
    setAutoRefreshEnabled(initial.enabled);
    setAutoRefreshSeconds(initial.intervalSeconds);
    secondsRemainingRef.current = initial.intervalSeconds;
    setSecondsRemaining(initial.intervalSeconds);
    setAutoRefreshPrefsLoaded(true);

    const unsubscribePrefs = subscribeToAutoRefreshPrefs(window, (prefs) => {
      setAutoRefreshEnabled(prefs.enabled);
      setAutoRefreshSeconds(prefs.intervalSeconds);
      secondsRemainingRef.current = prefs.intervalSeconds;
      setSecondsRemaining(prefs.intervalSeconds);
    });

    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === AUTO_REFRESH_STORAGE_KEY ||
        event.key === AUTO_REFRESH_INTERVAL_STORAGE_KEY
      ) {
        const synced = readAutoRefreshPrefs(window.localStorage);
        setAutoRefreshEnabled(synced.enabled);
        setAutoRefreshSeconds(synced.intervalSeconds);
        secondsRemainingRef.current = synced.intervalSeconds;
        setSecondsRemaining(synced.intervalSeconds);
      }
    };
    window.addEventListener("storage", handleStorage);

    const unsubscribeRefresh = subscribeToAutoRefresh(window, () => {
      const latest = readAutoRefreshPrefs(window.localStorage);
      secondsRemainingRef.current = latest.intervalSeconds;
      setSecondsRemaining(latest.intervalSeconds);
    });

    return () => {
      unsubscribePrefs();
      window.removeEventListener("storage", handleStorage);
      unsubscribeRefresh();
    };
  }, []);

  useEffect(() => {
    if (!autoRefreshPrefsLoaded || !autoRefreshEnabled || !effectiveUser) return;

    secondsRemainingRef.current = autoRefreshSeconds;
    setSecondsRemaining(autoRefreshSeconds);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }
      const next = secondsRemainingRef.current - 1;
      if (next <= 0) {
        secondsRemainingRef.current = autoRefreshSeconds;
        setSecondsRemaining(autoRefreshSeconds);
        requestAutoRefresh(window, "automatic");
      } else {
        secondsRemainingRef.current = next;
        setSecondsRemaining(next);
      }
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [autoRefreshEnabled, autoRefreshPrefsLoaded, autoRefreshSeconds, effectiveUser]);

  useEffect(() => {
    if (!uiHydrated) {
      const savedTheme = window.localStorage.getItem(THEME_KEY) === "paper" ? "paper" : "dusk";
      const savedCollapsed = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
      const savedTz = window.localStorage.getItem(TIMEZONE_KEY) ?? "";
      dispatch(
        hydrateUiPrefs({
          theme: savedTheme,
          sidebarCollapsed: savedCollapsed,
          preferredTimeZone: savedTz,
        })
      );
      document.documentElement.setAttribute("data-theme", savedTheme);
      return;
    }
    document.documentElement.setAttribute("data-theme", theme);
  }, [dispatch, uiHydrated, theme]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const toggleTheme = () => {
    const next = theme === "dusk" ? "paper" : "dusk";
    dispatch(toggleThemeAction());
    document.documentElement.setAttribute("data-theme", next);
    window.localStorage.setItem(THEME_KEY, next);
    document.cookie = `${THEME_KEY}=${next}; Path=/; SameSite=Lax; Max-Age=31536000`;
  };

  const toggleCollapsed = () => {
    const next = !collapsed;
    dispatch(toggleSidebarCollapsedAction());
    const serialized = next ? "1" : "0";
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, serialized);
    document.cookie = `${SIDEBAR_COLLAPSED_KEY}=${serialized}; Path=/; SameSite=Lax; Max-Age=31536000`;
  };

  const toggleAutoRefresh = () => {
    const next = !autoRefreshEnabled;
    writeAutoRefreshPrefs(
      { enabled: next, intervalSeconds: autoRefreshSeconds },
      window.localStorage,
      window
    );
  };

  const refreshCurrentPage = () => {
    secondsRemainingRef.current = autoRefreshSeconds;
    setSecondsRemaining(autoRefreshSeconds);
    requestAutoRefresh(window, "manual");
  };

  const handleLogout = async () => {
    await api.logout();
    dispatch(clearWorkspaceState());
    router.push("/login");
  };

  const sidebarContent = (isMobile: boolean) => {
    const compact = collapsed && !isMobile;

    return (
      <div className="flex h-full flex-col justify-between bg-studio-surface text-studio-ink">
        {/* Brand Header */}
        <div className="space-y-4 p-3">
          <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
            <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-studio-accent text-studio-accent-ink shadow-sm">
                <Sparkles className="h-4 w-4" />
              </div>
              {!compact && (
                <div className="flex items-center gap-1.5 truncate">
                  <span className="font-bold tracking-tight text-sm text-studio-ink truncate">
                    StudioPulse AI
                  </span>
                  <span className="rounded-full border border-studio-accent/35 bg-studio-accent/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-studio-accent">
                    v2
                  </span>
                </div>
              )}
            </Link>

            {isMobile ? (
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-elevated hover:text-studio-ink"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={toggleCollapsed}
                title={compact ? "Expand sidebar" : "Collapse sidebar"}
                aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
                className="hidden lg:inline-flex rounded-lg p-1.5 text-studio-muted hover:bg-studio-elevated hover:text-studio-ink"
              >
                {compact ? (
                  <PanelLeftOpen className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </button>
            )}
          </div>

          {/* Navigation Groups */}
          <nav className="space-y-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.heading} className="space-y-1">
                {!compact && (
                  <p className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-studio-muted/80">
                    {group.heading}
                  </p>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = item.isActive(pathname);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={compact ? item.label : undefined}
                        className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                          active
                            ? "bg-studio-accent/15 text-studio-ink border border-studio-accent/35 shadow-sm"
                            : "text-studio-muted border border-transparent hover:bg-studio-elevated/70 hover:text-studio-ink"
                        } ${compact ? "justify-center px-2" : ""}`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          {item.icon}
                          {!compact && <span className="truncate">{item.label}</span>}
                        </span>
                        {!compact && item.badge && (
                          <span className="rounded bg-studio-amber/20 border border-studio-amber/40 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-studio-amber">
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom Status & User Profile */}
        <div className="space-y-2.5 border-t border-studio-border p-3">
          {effectiveAiConfigured !== undefined && (
            <div
              title={effectiveAiConfigured ? "Gemini Ready" : "Add Key in Settings"}
              className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-[11px] font-medium ${
                effectiveAiConfigured
                  ? "border-studio-emerald/35 bg-studio-emerald/10 text-studio-emerald"
                  : "border-studio-amber/35 bg-studio-amber/10 text-studio-amber"
              } ${compact ? "justify-center px-1.5" : ""}`}
            >
              <Cpu className="h-3.5 w-3.5 shrink-0" />
              {!compact && (
                <span className="truncate">
                  {effectiveAiConfigured ? "Gemini Engine Ready" : "Configure Key in Settings"}
                </span>
              )}
            </div>
          )}

          {effectiveUser && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border border-studio-border bg-studio-bg p-2 ${
                compact ? "flex-col justify-center" : ""
              }`}
            >
              <Link
                href="/profile"
                title={
                  rankSummary.currentRank
                    ? `${effectiveUser.fullName} • ${rankSummary.currentRank.rankTitle}`
                    : `${effectiveUser.fullName} • Profile & Ranks`
                }
                className="flex items-center gap-2 min-w-0 flex-1 rounded-lg p-0.5 hover:bg-studio-elevated/60 transition"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-studio-elevated text-studio-accent">
                  <UserIcon className="h-3.5 w-3.5" />
                </div>
                {!compact && (
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="truncate text-xs font-semibold text-studio-ink">
                        {effectiveUser.fullName}
                      </p>
                      {rankSummary.currentRank && (
                        <span className="shrink-0 rounded border border-studio-amber/40 bg-studio-amber/10 px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-studio-amber">
                          {rankSummary.currentRank.stampLabel}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[10px] text-studio-muted">{effectiveUser.email}</p>
                  </div>
                )}
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-studio-border bg-studio-surface text-studio-muted hover:border-studio-rose/50 hover:text-studio-rose"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {!compact && (
            <div className="px-1 pt-0.5 text-center text-[10px] text-studio-muted">
              Developed by{" "}
              <a
                href="https://bishal-portfolio-chi.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-studio-accent hover:underline"
              >
                Bishal Kumar Shaw
              </a>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className={`min-h-screen w-full max-w-full overflow-x-clip bg-studio-bg text-studio-ink flex ${
        splitScroll ? "lg:h-screen lg:overflow-hidden" : ""
      }`}
    >
      <SessionIdleGuard />
      {/* Desktop Sticky Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 border-r border-studio-border sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[85vw] h-full border-r border-studio-border shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Right Workspace Column */}
      <div className={`flex flex-1 flex-col min-w-0 ${splitScroll ? "lg:min-h-0" : ""}`}>
        {/* Clean Minimal Top Header */}
        <header className="sticky top-0 z-30 border-b border-studio-border bg-studio-surface/90 backdrop-blur-md">
          <div className="mx-auto flex min-h-14 max-w-[1600px] flex-wrap items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-6 py-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="inline-flex lg:hidden items-center justify-center rounded-xl border border-studio-border bg-studio-bg p-2 text-studio-ink hover:border-studio-accent"
                aria-label="Open navigation sidebar"
              >
                <Menu className="h-4 w-4" />
              </button>

              {backHref && (
                <Link
                  href={backHref}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs font-medium text-studio-muted hover:border-studio-accent hover:text-studio-ink shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{backLabel || "Back"}</span>
                </Link>
              )}

              <div className="min-w-0">
                {pageTitle && (
                  <h1 className="truncate text-sm sm:text-base font-bold text-studio-ink">
                    {pageTitle}
                  </h1>
                )}
                {pageSubtitle && (
                  <p className="truncate text-[11px] text-studio-muted font-mono">
                    {pageSubtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
              {headerActions}

              {effectiveUser && autoRefreshPrefsLoaded && (
                <>
                  <button
                    type="button"
                    onClick={refreshCurrentPage}
                    title="Refresh data on this page"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs font-medium text-studio-muted transition hover:border-studio-accent/50 hover:text-studio-ink"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoRefreshEnabled}
                    aria-label={
                      autoRefreshEnabled
                        ? `Automatic data refresh on, refreshing in ${formatAutoRefreshCountdown(
                            secondsRemaining
                          )}`
                        : "Automatic data refresh off"
                    }
                    onClick={toggleAutoRefresh}
                    title={
                      autoRefreshEnabled
                        ? `Refreshing every ${formatAutoRefreshCountdown(
                            autoRefreshSeconds
                          )} (next in ${formatAutoRefreshCountdown(
                            secondsRemaining
                          )}). Click to turn off or adjust interval in Settings.`
                        : `Automatic refresh is off (${formatAutoRefreshCountdown(
                            autoRefreshSeconds
                          )} configured in Settings)`
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                      autoRefreshEnabled
                        ? "border-studio-emerald/40 bg-studio-emerald/10 text-studio-emerald"
                        : "border-studio-border bg-studio-bg text-studio-muted hover:border-studio-accent/50 hover:text-studio-ink"
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    <span>Auto {autoRefreshEnabled ? "On" : "Off"}</span>
                    {autoRefreshEnabled && (
                      <span
                        data-testid="auto-refresh-countdown"
                        className="rounded-md bg-studio-emerald/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-studio-emerald"
                      >
                        {formatAutoRefreshCountdown(secondsRemaining)}
                      </span>
                    )}
                  </button>
                  <Link
                    href="/settings#auto-refresh-settings"
                    title={`Configure auto-refresh interval in Settings (currently every ${formatAutoRefreshCountdown(
                      autoRefreshSeconds
                    )})`}
                    className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-studio-border bg-studio-bg px-2 py-1.5 text-[11px] font-mono text-studio-muted transition hover:border-studio-accent/50 hover:text-studio-ink"
                  >
                    <Settings className="h-3 w-3" />
                    <span>{formatAutoRefreshCountdown(autoRefreshSeconds)}</span>
                  </Link>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  if (onOpenTutorial) {
                    onOpenTutorial();
                  } else {
                    router.push("/dashboard?tutorial=1");
                  }
                }}
                title="Open creator walkthrough tutorial"
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs font-medium text-studio-muted transition hover:border-studio-accent/50 hover:text-studio-ink"
              >
                <HelpCircle className="h-3.5 w-3.5 text-studio-accent" />
                <span className="hidden sm:inline">Tutorial</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                title={theme === "dusk" ? "Switch to Warm Paper theme" : "Switch to Soft Dusk theme"}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs font-medium text-studio-muted transition hover:border-studio-accent/50 hover:text-studio-ink"
              >
                {theme === "dusk" ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-studio-amber" />
                    <span className="hidden sm:inline">Warm Paper</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5 text-studio-pulse" />
                    <span className="hidden sm:inline">Soft Dusk</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div
          className={`flex-1 flex flex-col min-w-0 ${
            splitScroll ? "lg:min-h-0 lg:overflow-hidden" : ""
          }`}
        >
          {children}
        </div>

        {/* Clean Studio Footer */}
        <footer className="border-t border-studio-border bg-studio-surface/60 px-4 sm:px-6 py-3 text-center text-xs text-studio-muted">
          StudioPulse AI v2 &bull; Developed by{" "}
          <a
            href="https://bishal-portfolio-chi.vercel.app/"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-studio-accent hover:underline"
          >
            Bishal Kumar Shaw
          </a>
        </footer>
      </div>
    </div>
  );
}
