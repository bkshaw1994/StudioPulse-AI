"use client";

import Link from "next/link";

export default function AppErrorBoundary({
  error,
  reset,
}: Readonly<{
  error: Error & { digest?: string };
  reset: () => void;
}>) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-studio-bg px-4 py-8">
      <section className="w-full max-w-md rounded-2xl border border-studio-rose/40 bg-studio-surface p-6 text-center shadow-xl space-y-4">
        <p className="text-xs font-bold uppercase tracking-widest text-studio-rose">StudioPulse Error</p>
        <h1 className="text-lg font-bold text-studio-ink">Something went wrong rendering this view</h1>
        <p className="text-xs text-studio-muted">
          {error.message || "An unexpected client error occurred."}
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={reset}
            className="rounded-xl bg-studio-accent px-4 py-2 text-xs font-semibold text-studio-accent-ink hover:opacity-90"
          >
            Try Again
          </button>
          <Link
            href="/dashboard"
            className="rounded-xl border border-studio-border bg-studio-bg px-4 py-2 text-xs font-medium text-studio-ink hover:border-studio-accent"
          >
            Back to Dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}
