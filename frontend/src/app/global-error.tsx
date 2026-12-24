"use client";

export default function GlobalAppError({
  reset,
}: Readonly<{
  error: Error & { digest?: string };
  reset: () => void;
}>) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-100 p-4">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center space-y-4">
          <h1 className="text-lg font-bold">Application Error</h1>
          <p className="text-xs text-slate-400">
            StudioPulse hit an unexpected error. Reload or retry below.
          </p>
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950"
          >
            Reload Workspace
          </button>
        </div>
      </body>
    </html>
  );
}
