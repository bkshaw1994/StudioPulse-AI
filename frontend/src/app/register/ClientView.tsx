"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, KeyRound, Loader2, Sparkles, Youtube } from "lucide-react";
import { api, ApiError, getStoredToken, storeAuthSession } from "@/lib/api";
import { useAppDispatch } from "@/store/hooks";
import { clearWorkspaceState } from "@/store/workspaceSlice";

type ConnectMethod = "channel" | "oauth";

export default function RegisterPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [connectMethod, setConnectMethod] = useState<ConnectMethod>("channel");
  const [youtubeChannelUrl, setYoutubeChannelUrl] = useState("");
  const [googleOauthToken, setGoogleOauthToken] = useState("");
  const [googleOauthClientId, setGoogleOauthClientId] = useState("");
  const [googleOauthClientSecret, setGoogleOauthClientSecret] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (getStoredToken()) {
      router.replace("/dashboard");
    }
  }, [router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedChannel = youtubeChannelUrl.trim();
    const trimmedToken = googleOauthToken.trim();

    if (connectMethod === "channel" && !trimmedChannel) {
      setError("Please enter your YouTube channel URL or @handle (e.g. https://www.youtube.com/@yourhandle).");
      return;
    }
    if (connectMethod === "oauth" && !trimmedToken) {
      setError("Please paste a valid Google OAuth access token (ya29...) or refresh token (1//...).");
      return;
    }

    setSubmitting(true);
    try {
      const auth = await api.register({
        fullName,
        email,
        password,
        youtubeChannelUrl: trimmedChannel || undefined,
        googleOauthToken: connectMethod === "oauth" ? trimmedToken : undefined,
        googleOauthClientId:
          connectMethod === "oauth" && googleOauthClientId.trim()
            ? googleOauthClientId.trim()
            : undefined,
        googleOauthClientSecret:
          connectMethod === "oauth" && googleOauthClientSecret.trim()
            ? googleOauthClientSecret.trim()
            : undefined,
      });
      dispatch(clearWorkspaceState());
      storeAuthSession(auth);
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to connect to StudioPulse backend."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-studio-bg flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-studio-border bg-studio-surface p-7 shadow-xl">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-studio-accent text-studio-accent-ink">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-studio-ink">StudioPulse AI v2</h1>
            <p className="text-xs text-studio-muted">Create your creator studio account</p>
          </div>
        </div>

        <h2 className="text-xl font-semibold text-studio-ink">Create Workspace Account</h2>
        <p className="mt-1 text-sm text-studio-muted">
          Connect using your YouTube Channel URL or a Google OAuth token to post &amp; edit videos directly from the portal.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="register-full-name"
                className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5"
              >
                Full Name
              </label>
              <input
                id="register-full-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="register-email"
                className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5"
              >
                Email
              </label>
              <input
                id="register-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="creator@studiopulse.ai"
                className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
              />
            </div>
          </div>

          {/* Connection Option Switcher */}
          <div className="rounded-xl border border-studio-border bg-studio-bg/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-studio-muted">
                YouTube Connection Method
              </span>
              <div className="inline-flex rounded-lg border border-studio-border bg-studio-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setConnectMethod("channel")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    connectMethod === "channel"
                      ? "bg-studio-accent text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  <Youtube className="h-3.5 w-3.5" />
                  <span>Channel URL</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConnectMethod("oauth")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    connectMethod === "oauth"
                      ? "bg-studio-amber text-studio-accent-ink"
                      : "text-studio-muted hover:text-studio-ink"
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Google OAuth Token</span>
                </button>
              </div>
            </div>

            {connectMethod === "channel" ? (
              <div>
                <label
                  htmlFor="register-youtube-channel"
                  className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5"
                >
                  <Youtube className="h-3.5 w-3.5 text-studio-rose" />
                  <span>YouTube Channel URL or @handle</span>
                </label>
                <input
                  id="register-youtube-channel"
                  type="text"
                  required={connectMethod === "channel"}
                  maxLength={500}
                  value={youtubeChannelUrl}
                  onChange={(e) => setYoutubeChannelUrl(e.target.value)}
                  placeholder="https://www.youtube.com/@yourhandle or @yourhandle"
                  className="w-full rounded-xl border border-studio-border bg-studio-surface px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] text-studio-muted">
                  Auto-connects your channel analytics and AI Publishing Kit. You can also authorize OAuth anytime to post &amp; edit videos.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="register-google-oauth-token"
                    className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-studio-amber" />
                    <span>Google OAuth Token (Access or Refresh Token)</span>
                  </label>
                  <textarea
                    id="register-google-oauth-token"
                    required={connectMethod === "oauth"}
                    rows={2}
                    maxLength={4096}
                    value={googleOauthToken}
                    onChange={(e) => setGoogleOauthToken(e.target.value)}
                    placeholder="ya29.a0... (access token) or 1//0g... (refresh token)"
                    className="w-full rounded-xl border border-studio-border bg-studio-surface px-3.5 py-2 text-xs font-mono text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-studio-muted">
                    Encrypted with AES-256-GCM at rest. Unlocks direct Shorts posting &amp; live title/description/tag editing and auto-links your YouTube channel.
                  </p>
                </div>

                {googleOauthToken.trim().startsWith("1//") && (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="register-oauth-client-id"
                        className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1"
                      >
                        OAuth Client ID (for Refresh Token)
                      </label>
                      <input
                        id="register-oauth-client-id"
                        type="text"
                        value={googleOauthClientId}
                        onChange={(e) => setGoogleOauthClientId(e.target.value)}
                        placeholder="Optional if server configured"
                        className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="register-oauth-client-secret"
                        className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1"
                      >
                        OAuth Client Secret
                      </label>
                      <input
                        id="register-oauth-client-secret"
                        type="password"
                        value={googleOauthClientSecret}
                        onChange={(e) => setGoogleOauthClientSecret(e.target.value)}
                        placeholder="GOCSPX-..."
                        className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="register-optional-channel"
                    className="block text-[11px] font-medium uppercase tracking-wider text-studio-muted mb-1"
                  >
                    YouTube Channel URL (Optional — auto-detected from OAuth)
                  </label>
                  <input
                    id="register-optional-channel"
                    type="text"
                    maxLength={500}
                    value={youtubeChannelUrl}
                    onChange={(e) => setYoutubeChannelUrl(e.target.value)}
                    placeholder="https://www.youtube.com/@yourhandle"
                    className="w-full rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5"
            >
              Password
            </label>
            <input
              id="register-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-studio-accent px-4 py-2.5 text-sm font-semibold text-studio-accent-ink hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Creating workspace...</span>
              </>
            ) : (
              <>
                <span>Create Account &amp; Connect</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-studio-muted">
          Already registered?{" "}
          <Link href="/login" className="font-semibold text-studio-accent hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
