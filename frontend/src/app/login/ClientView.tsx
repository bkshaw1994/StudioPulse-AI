"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import { api, ApiError, getStoredToken, storeAuthSession } from "@/lib/api";
import { useAppDispatch } from "@/store/hooks";
import { clearWorkspaceState } from "@/store/workspaceSlice";

export default function LoginPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  useEffect(() => {
    if (getStoredToken()) {
      router.replace("/dashboard");
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const reason = params.get("reason");
    if (reason === "idle") {
      setSessionNotice("You were automatically logged out due to inactivity.");
    } else if (reason === "session_expired") {
      setSessionNotice("Your session expired. Please sign in again.");
    }
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const auth = await api.login({ email, password });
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
      <div className="w-full max-w-md rounded-2xl border border-studio-border bg-studio-surface p-7 shadow-xl">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-studio-accent text-studio-accent-ink">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-studio-ink">StudioPulse AI v2</h1>
            <p className="text-xs text-studio-muted">Multimodal Creator Packaging Studio</p>
          </div>
        </div>

        <h2 className="text-xl font-semibold text-studio-ink">Sign in to your workspace</h2>
        <p className="mt-1 text-sm text-studio-muted">
          Access your projects, BYOK Gemini settings, and generation diffs.
        </p>

        {sessionNotice && (
          <div className="mt-4 rounded-xl border border-studio-amber/40 bg-studio-amber/10 px-4 py-3 text-xs text-studio-amber">
            {sessionNotice}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-studio-rose/40 bg-studio-rose/10 px-4 py-3 text-xs text-studio-rose">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="creator@studiopulse.ai"
              className="w-full rounded-xl border border-studio-border bg-studio-bg px-3.5 py-2.5 text-sm text-studio-ink placeholder:text-studio-muted/60 focus:border-studio-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-studio-muted mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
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
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-studio-muted">
          Need an account?{" "}
          <Link href="/register" className="font-semibold text-studio-accent hover:underline">
            Create workspace
          </Link>
        </p>

        <p className="mt-4 border-t border-studio-border pt-3 text-center text-[11px] text-studio-muted">
          Developed by{" "}
          <a
            href="https://bishal-portfolio-chi.vercel.app/"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-studio-accent hover:underline"
          >
            Bishal Kumar Shaw
          </a>
        </p>
      </div>
    </div>
  );
}
