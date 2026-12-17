export const AUTO_REFRESH_STORAGE_KEY = "studiopulse_auto_refresh";
export const AUTO_REFRESH_INTERVAL_STORAGE_KEY = "studiopulse_auto_refresh_seconds";
export const DEFAULT_AUTO_REFRESH_SECONDS = 30;
export const MIN_AUTO_REFRESH_SECONDS = 10;
export const MAX_AUTO_REFRESH_SECONDS = 3600;
export const AUTO_REFRESH_INTERVAL_MS = DEFAULT_AUTO_REFRESH_SECONDS * 1000;

export const AUTO_REFRESH_PRESETS: ReadonlyArray<{ seconds: number; label: string }> = [
  { seconds: 15, label: "15s" },
  { seconds: 30, label: "30s" },
  { seconds: 60, label: "1m" },
  { seconds: 120, label: "2m" },
  { seconds: 300, label: "5m" },
];

export type AutoRefreshSource = "manual" | "automatic";

export interface AutoRefreshPrefs {
  enabled: boolean;
  intervalSeconds: number;
}

const AUTO_REFRESH_EVENT = "studiopulse:refresh-data";
const AUTO_REFRESH_PREFS_EVENT = "studiopulse:auto-refresh-prefs";

export function normalizeAutoRefreshSeconds(raw: unknown): number {
  let numeric: number;
  if (typeof raw === "number") {
    numeric = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) {
      return DEFAULT_AUTO_REFRESH_SECONDS;
    }
    numeric = Number(trimmed);
  } else {
    return DEFAULT_AUTO_REFRESH_SECONDS;
  }

  if (!Number.isFinite(numeric)) {
    return DEFAULT_AUTO_REFRESH_SECONDS;
  }
  return Math.min(
    MAX_AUTO_REFRESH_SECONDS,
    Math.max(MIN_AUTO_REFRESH_SECONDS, Math.round(numeric))
  );
}

export function formatAutoRefreshCountdown(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  if (safeSeconds < 60) {
    return `${safeSeconds}s`;
  }
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function readAutoRefreshPrefs(storage?: Pick<Storage, "getItem"> | null): AutoRefreshPrefs {
  if (!storage) {
    return { enabled: false, intervalSeconds: DEFAULT_AUTO_REFRESH_SECONDS };
  }
  const enabled = storage.getItem(AUTO_REFRESH_STORAGE_KEY) === "1";
  const rawSeconds = storage.getItem(AUTO_REFRESH_INTERVAL_STORAGE_KEY);
  const intervalSeconds = rawSeconds !== null
    ? normalizeAutoRefreshSeconds(rawSeconds)
    : DEFAULT_AUTO_REFRESH_SECONDS;
  return { enabled, intervalSeconds };
}

export function writeAutoRefreshPrefs(
  prefs: Partial<AutoRefreshPrefs>,
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
  target?: EventTarget | null
): AutoRefreshPrefs {
  const current = readAutoRefreshPrefs(storage);
  const next: AutoRefreshPrefs = {
    enabled: typeof prefs.enabled === "boolean" ? prefs.enabled : current.enabled,
    intervalSeconds:
      prefs.intervalSeconds !== undefined
        ? normalizeAutoRefreshSeconds(prefs.intervalSeconds)
        : current.intervalSeconds,
  };
  if (storage) {
    storage.setItem(AUTO_REFRESH_STORAGE_KEY, next.enabled ? "1" : "0");
    storage.setItem(AUTO_REFRESH_INTERVAL_STORAGE_KEY, String(next.intervalSeconds));
  }
  if (target) {
    target.dispatchEvent(new CustomEvent(AUTO_REFRESH_PREFS_EVENT, { detail: next }));
  }
  return next;
}

export function subscribeToAutoRefreshPrefs(
  target: EventTarget,
  handler: (prefs: AutoRefreshPrefs) => void
): () => void {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<Partial<AutoRefreshPrefs> | undefined>).detail;
    handler({
      enabled: Boolean(detail?.enabled),
      intervalSeconds: normalizeAutoRefreshSeconds(detail?.intervalSeconds),
    });
  };
  target.addEventListener(AUTO_REFRESH_PREFS_EVENT, listener);
  return () => target.removeEventListener(AUTO_REFRESH_PREFS_EVENT, listener);
}

export function requestAutoRefresh(target: EventTarget, source: AutoRefreshSource): void {
  target.dispatchEvent(new CustomEvent(AUTO_REFRESH_EVENT, { detail: { source } }));
}

export function subscribeToAutoRefresh(
  target: EventTarget,
  handler: (source: AutoRefreshSource) => void
): () => void {
  const listener = (event: Event) => {
    const source = (event as CustomEvent<{ source?: unknown }>).detail?.source;
    handler(source === "automatic" ? "automatic" : "manual");
  };

  target.addEventListener(AUTO_REFRESH_EVENT, listener);
  return () => target.removeEventListener(AUTO_REFRESH_EVENT, listener);
}
