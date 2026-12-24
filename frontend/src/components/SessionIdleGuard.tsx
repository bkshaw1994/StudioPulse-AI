"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, Loader2, LogOut, ShieldAlert } from "lucide-react";
import { api, clearAuthSession, getStoredToken } from "@/lib/api";
import { useAppDispatch } from "@/store/hooks";
import { clearWorkspaceState } from "@/store/workspaceSlice";

const DEFAULT_IDLE_WARNING_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_LOGOUT_GRACE_MS = 60 * 1000; // 60 seconds
const LAST_ACTIVITY_KEY = "studiopulse_last_activity_at";
const LOGOUT_SYNC_KEY = "studiopulse_logout_sync";

function parsePositiveMs(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 5_000 ? parsed : fallback;
}

const IDLE_WARNING_MS = parsePositiveMs(
  process.env.NEXT_PUBLIC_IDLE_WARNING_MS,
  DEFAULT_IDLE_WARNING_MS
);
const LOGOUT_GRACE_MS = parsePositiveMs(
  process.env.NEXT_PUBLIC_IDLE_LOGOUT_GRACE_MS,
  DEFAULT_LOGOUT_GRACE_MS
);

export function SessionIdleGuard() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [warningOpen, setWarningOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(LOGOUT_GRACE_MS / 1000));
  const [extending, setExtending] = useState(false);

  const lastActivityRef = useRef<number>(Date.now());
  const warningDeadlineRef = useRef<number | null>(null);
  const warningOpenRef = useRef(false);
  const loggingOutRef = useRef(false);
  const lastThrottleWriteRef = useRef<number>(0);

  const performAutoLogout = useCallback(
    async (reason: "idle" | "manual") => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      warningOpenRef.current = false;
      setWarningOpen(false);
      await api.logout();
      dispatch(clearWorkspaceState());
      router.replace(reason === "idle" ? "/login?reason=idle" : "/login");
    },
    [dispatch, router]
  );

  const recordActivity = useCallback((now = Date.now(), force = false) => {
    if (warningOpenRef.current && !force) {
      return;
    }
    lastActivityRef.current = now;
    if (force || now - lastThrottleWriteRef.current >= 1_000) {
      lastThrottleWriteRef.current = now;
      try {
        window.localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const handleStayLoggedIn = async () => {
    setExtending(true);
    try {
      const refreshed = await api.refreshSession();
      if (!refreshed) {
        await performAutoLogout("idle");
        return;
      }
      warningDeadlineRef.current = null;
      warningOpenRef.current = false;
      setWarningOpen(false);
      setSecondsLeft(Math.ceil(LOGOUT_GRACE_MS / 1000));
      recordActivity(Date.now(), true);
    } finally {
      setExtending(false);
    }
  };

  useEffect(() => {
    if (!getStoredToken()) {
      return;
    }

    recordActivity(Date.now(), true);

    const onUserActivity = () => {
      recordActivity(Date.now());
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
      "click",
    ];

    for (const evt of activityEvents) {
      window.addEventListener(evt, onUserActivity, { passive: true });
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === LOGOUT_SYNC_KEY || (e.key === "studiopulse_jwt_token" && !e.newValue)) {
        clearAuthSession(false);
        dispatch(clearWorkspaceState());
        router.replace("/login");
      } else if (e.key === LAST_ACTIVITY_KEY && e.newValue) {
        const ts = Number(e.newValue);
        if (Number.isFinite(ts) && ts > lastActivityRef.current) {
          lastActivityRef.current = ts;
          if (warningOpenRef.current) {
            warningDeadlineRef.current = null;
            warningOpenRef.current = false;
            setWarningOpen(false);
          }
        }
      }
    };
    window.addEventListener("storage", onStorage);

    const checkIdleState = () => {
      if (loggingOutRef.current || !getStoredToken()) {
        return;
      }

      const now = Date.now();
      const idleElapsed = now - lastActivityRef.current;

      if (idleElapsed >= IDLE_WARNING_MS + LOGOUT_GRACE_MS) {
        void performAutoLogout("idle");
        return;
      }

      if (!warningOpenRef.current) {
        if (idleElapsed >= IDLE_WARNING_MS) {
          const deadline = lastActivityRef.current + IDLE_WARNING_MS + LOGOUT_GRACE_MS;
          warningDeadlineRef.current = deadline;
          warningOpenRef.current = true;
          setWarningOpen(true);
          setSecondsLeft(Math.max(1, Math.ceil((deadline - now) / 1000)));
        }
        return;
      }

      const deadline = warningDeadlineRef.current ?? (now + LOGOUT_GRACE_MS);
      const remainingMs = deadline - now;
      if (remainingMs <= 0) {
        void performAutoLogout("idle");
      } else {
        setSecondsLeft(Math.max(1, Math.ceil(remainingMs / 1000)));
      }
    };

    const intervalId = window.setInterval(checkIdleState, 500);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkIdleState();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("storage", onStorage);
      for (const evt of activityEvents) {
        window.removeEventListener(evt, onUserActivity);
      }
    };
  }, [performAutoLogout, recordActivity, router]);

  if (!warningOpen) {
    return null;
  }

  const totalSeconds = Math.max(1, Math.ceil(LOGOUT_GRACE_MS / 1000));
  const progressPct = Math.max(0, Math.min(100, (secondsLeft / totalSeconds) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="idle-session-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-studio-border bg-studio-surface p-6 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-studio-amber/40 bg-studio-amber/15 text-studio-amber">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 id="idle-session-title" className="text-base font-bold text-studio-ink">
              Still there? Session expiring soon
            </h2>
            <p className="text-xs leading-relaxed text-studio-muted">
              You have been inactive for a while. For your account security, you will be automatically logged out if no action is taken.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-studio-border bg-studio-bg p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-studio-muted">
              <Clock className="h-3.5 w-3.5 text-studio-rose" />
              Auto-logout countdown
            </span>
            <span className="font-mono font-bold text-studio-rose">{secondsLeft}s</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-studio-border/60">
            <div
              className="h-full rounded-full bg-studio-rose transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={extending}
            onClick={() => void performAutoLogout("manual")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-studio-border bg-studio-bg px-4 py-2 text-xs font-medium text-studio-ink hover:border-studio-rose hover:text-studio-rose disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log Out
          </button>
          <button
            type="button"
            disabled={extending}
            onClick={() => void handleStayLoggedIn()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-60"
          >
            {extending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Refreshing session...</span>
              </>
            ) : (
              <span>Stay Logged In</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
