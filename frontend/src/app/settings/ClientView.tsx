"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, KeyRound, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { StudioShell } from "@/components/StudioShell";
import { StudioLoadingState } from "@/components/LoadingState";
import { useAutoRefreshRequest } from "@/hooks/useAutoRefreshRequest";
import { api, getStoredToken } from "@/lib/api";
import {
  AUTO_REFRESH_PRESETS,
  DEFAULT_AUTO_REFRESH_SECONDS,
  MAX_AUTO_REFRESH_SECONDS,
  MIN_AUTO_REFRESH_SECONDS,
  formatAutoRefreshCountdown,
  normalizeAutoRefreshSeconds,
  readAutoRefreshPrefs,
  subscribeToAutoRefreshPrefs,
  writeAutoRefreshPrefs,
} from "@/lib/autoRefresh";
import { ApiKeyStatusResponse, UserSummary } from "@/types/api";

export default function SettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserSummary | null>(null);
  const [status, setStatus] = useState<ApiKeyStatusResponse | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState(false);
  const [autoRefreshSeconds, setAutoRefreshSeconds] = useState(DEFAULT_AUTO_REFRESH_SECONDS);
  const [customSecondsInput, setCustomSecondsInput] = useState(String(DEFAULT_AUTO_REFRESH_SECONDS));

  const load = useCallback(async () => {
    const [me, keyStatus] = await Promise.all([api.me(), api.getApiKeyStatus()]);
    setUser(me);
    setStatus(keyStatus);
  }, []);

  useAutoRefreshRequest(() =>
    load().catch((err) =>
      setError(err instanceof Error ? err.message : "Failed to refresh settings")
    )
  );

  useEffect(() => {
    const prefs = readAutoRefreshPrefs(window.localStorage);
    setAutoRefreshEnabled(prefs.enabled);
    setAutoRefreshSeconds(prefs.intervalSeconds);
    setCustomSecondsInput(String(prefs.intervalSeconds));

    return subscribeToAutoRefreshPrefs(window, (updated) => {
      setAutoRefreshEnabled(updated.enabled);
      setAutoRefreshSeconds(updated.intervalSeconds);
      setCustomSecondsInput(String(updated.intervalSeconds));
    });
  }, []);

  useEffect(() => {
    if (!getStoredToken()) {
      router.replace("/login");
      return;
    }
    load()
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings"))
      .finally(() => setLoading(false));
  }, [router, load]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const updated = await api.saveApiKey(apiKeyInput);
      setStatus(updated);
      setApiKeyInput("");
      setMessage("Personal Gemini API key encrypted with AES-256-GCM and saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save API key");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const updated = await api.deleteApiKey();
      setStatus(updated);
      setMessage("Removed stored BYOK Gemini key. Free-tier fallback quota applies.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete API key");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAutoRefreshSetting = (nextEnabled: boolean) => {
    const updated = writeAutoRefreshPrefs(
      { enabled: nextEnabled, intervalSeconds: autoRefreshSeconds },
      window.localStorage,
      window
    );
    setAutoRefreshEnabled(updated.enabled);
    setMessage(
      updated.enabled
        ? `Auto-refresh timer enabled (every ${formatAutoRefreshCountdown(updated.intervalSeconds)}).`
        : "Auto-refresh timer paused."
    );
  };

  const handleSelectIntervalPreset = (seconds: number) => {
    const updated = writeAutoRefreshPrefs(
      { enabled: autoRefreshEnabled, intervalSeconds: seconds },
      window.localStorage,
      window
    );
    setAutoRefreshSeconds(updated.intervalSeconds);
    setCustomSecondsInput(String(updated.intervalSeconds));
    setMessage(
      `Auto-refresh interval set to ${formatAutoRefreshCountdown(updated.intervalSeconds)}.`
    );
  };

  const handleSaveCustomInterval = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalized = normalizeAutoRefreshSeconds(customSecondsInput);
    const updated = writeAutoRefreshPrefs(
      { enabled: autoRefreshEnabled, intervalSeconds: normalized },
      window.localStorage,
      window
    );
    setAutoRefreshSeconds(updated.intervalSeconds);
    setCustomSecondsInput(String(updated.intervalSeconds));
    setMessage(
      `Auto-refresh interval updated to ${formatAutoRefreshCountdown(updated.intervalSeconds)}.`
    );
  };

  if (loading) {
    return <StudioLoadingState />;
  }

  const nextQuotaReset = new Date();
  nextQuotaReset.setUTCHours(24, 0, 0, 0);
  const nextQuotaResetLabel = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(nextQuotaReset);

  const quotaPct = status
    ? Math.min(100, Math.round((status.dailyFreeRunsUsed / Math.max(1, status.dailyFreeRunsLimit)) * 100))
    : 0;

  return (
    <StudioShell
      user={user}
      aiConfigured={Boolean(status?.hasByokKey || status?.serverFallbackAvailable)}
      pageTitle="BYOK & Quota Settings"
      pageSubtitle="AES-256-GCM Encrypted Gemini Keys & Free-Tier Quota"
    >
      <main className="mx-auto w-full max-w-3xl px-3 sm:px-6 py-6 sm:py-8 space-y-6">
        <div>
          <p className="text-sm text-studio-muted">
            Bring Your Own Key (BYOK) for unlimited StudioPulse AI runs. Keys are encrypted at rest
            in PostgreSQL using AES-256-GCM with a per-record 12-byte IV.
          </p>
        </div>

        {message && (
          <div className="flex items-center gap-2 rounded-xl border border-studio-emerald/40 bg-studio-emerald/10 px-4 py-3 text-sm text-studio-emerald">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-sm text-studio-rose">
            {error}
          </div>
        )}

        {/* BYOK Card */}
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-studio-accent/15 border border-studio-accent/30">
                <KeyRound className="h-5 w-5 text-studio-accent" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-studio-ink">Gemini API Key (BYOK)</h2>
                <p className="text-xs text-studio-muted">
                  {status?.hasByokKey
                    ? `Active encrypted key ending in ${status.maskedKey}`
                    : "No personal key stored — using server fallback quota when available."}
                </p>
              </div>
            </div>

            {status?.hasByokKey && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="inline-flex items-center gap-1.5 rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-3 py-1.5 text-xs font-medium text-studio-rose hover:bg-studio-rose/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Key
              </button>
            )}
          </div>

          <form onSubmit={handleSave} className="space-y-3">
            <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted">
              {status?.hasByokKey ? "Replace Stored Key" : "Save Personal Gemini API Key"}
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="password"
                required
                minLength={12}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Paste your Gemini API key..."
                className="flex-1 rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-studio-accent px-5 py-2.5 text-sm font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Encrypt &amp; Save
              </button>
            </div>
            <p className="inline-flex items-center gap-1.5 text-[11px] text-studio-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-studio-emerald" />
              Raw keys are never returned by the API or written to logs.
            </p>
          </form>
        </section>

        {/* Free-Tier Quota Bar */}
        <section className="rounded-2xl border border-studio-border bg-studio-surface p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-studio-ink">Daily Free-Tier Quota</h2>
              <p className="text-xs text-studio-muted">
                Applies only when running on the server fallback key. Resets daily (UTC).
              </p>
            </div>
            <span className="font-mono text-sm font-semibold text-studio-ink">
              {status?.dailyFreeRunsUsed ?? 0} / {status?.dailyFreeRunsLimit ?? 10} runs
            </span>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-studio-bg border border-studio-border">
            <div
              className={`h-full transition-all ${
                quotaPct >= 90 ? "bg-studio-rose" : "bg-studio-accent"
              }`}
              style={{ width: `${quotaPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-studio-muted">
            <span>
              Server fallback:{" "}
              <strong className="text-studio-ink">
                {status?.serverFallbackAvailable ? "Configured" : "Not configured"}
              </strong>
            </span>
            <span>Next reset: {nextQuotaResetLabel} UTC</span>
          </div>
        </section>

        {/* Auto-Refresh Timer Card */}
        <section
          id="auto-refresh-settings"
          className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-studio-emerald/15 border border-studio-emerald/30">
                <Clock className="h-5 w-5 text-studio-emerald" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-studio-ink">Auto-Refresh Timer</h2>
                <p className="text-xs text-studio-muted">
                  Choose how often the workspace refreshes active pages when the header timer is on.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autoRefreshEnabled}
              onClick={() => handleToggleAutoRefreshSetting(!autoRefreshEnabled)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                autoRefreshEnabled
                  ? "border-studio-emerald/40 bg-studio-emerald/15 text-studio-emerald"
                  : "border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
              }`}
            >
              <span>{autoRefreshEnabled ? "Timer On" : "Timer Off"}</span>
            </button>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-medium uppercase tracking-wider text-studio-muted">
              Refresh Interval Presets
            </p>
            <div className="flex flex-wrap gap-2">
              {AUTO_REFRESH_PRESETS.map((preset) => {
                const selected = autoRefreshSeconds === preset.seconds;
                return (
                  <button
                    key={preset.seconds}
                    type="button"
                    onClick={() => handleSelectIntervalPreset(preset.seconds)}
                    className={`rounded-xl border px-3.5 py-2 font-mono text-xs font-semibold transition ${
                      selected
                        ? "border-studio-accent bg-studio-accent text-white"
                        : "border-studio-border bg-studio-bg text-studio-muted hover:border-studio-accent/50 hover:text-studio-ink"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSaveCustomInterval} className="space-y-2.5">
            <label
              htmlFor="custom-refresh-seconds"
              className="block text-xs font-medium uppercase tracking-wider text-studio-muted"
            >
              Custom Interval ({MIN_AUTO_REFRESH_SECONDS}&ndash;{MAX_AUTO_REFRESH_SECONDS} seconds)
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="custom-refresh-seconds"
                type="number"
                min={MIN_AUTO_REFRESH_SECONDS}
                max={MAX_AUTO_REFRESH_SECONDS}
                value={customSecondsInput}
                onChange={(e) => setCustomSecondsInput(e.target.value)}
                className="w-full sm:w-44 rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2 text-sm font-mono text-studio-ink focus:border-studio-accent focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded-xl border border-studio-border bg-studio-bg px-4 py-2 text-xs font-semibold text-studio-ink transition hover:border-studio-accent"
              >
                Apply Custom Time
              </button>
            </div>
            <p className="text-[11px] text-studio-muted">
              Current header timer:{" "}
              <strong className="font-mono text-studio-ink">
                {formatAutoRefreshCountdown(autoRefreshSeconds)}
              </strong>{" "}
              ({autoRefreshEnabled ? "live countdown visible in top header" : "currently paused"}).
            </p>
          </form>
        </section>
      </main>
    </StudioShell>
  );
}
