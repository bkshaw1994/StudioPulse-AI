"use client";

export default function MarketingError({
  reset,
}: Readonly<{
  error: Error & { digest?: string };
  reset: () => void;
}>) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6 text-center">
      <div className="max-w-md space-y-4 rounded-2xl border border-white/10 bg-black/40 p-6">
        <h1 className="text-lg font-bold">Something went wrong</h1>
        <p className="text-sm opacity-80">Please try reloading the page.</p>
        <button
          type="button"
          onClick={reset}
          className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-black"
        >
          Retry
        </button>
      </div>
    </main>
  );
}
