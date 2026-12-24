import { LoaderCircle } from "lucide-react";

interface DataLoadingStateProps {
  label?: string;
}

interface StudioLoadingStateProps {
  title?: string;
  description?: string;
}

export function DataLoadingState({ label = "Loading data..." }: DataLoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex items-center justify-center gap-3 rounded-2xl border border-studio-border bg-studio-surface/70 px-4 py-8 text-sm text-studio-muted"
    >
      <LoaderCircle className="h-5 w-5 shrink-0 text-studio-accent motion-safe:animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function StudioLoadingState({
  title = "Loading your workspace",
  description = "We're fetching your latest data. This can take a moment.",
}: StudioLoadingStateProps) {
  return (
    <main
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex min-h-screen items-center justify-center bg-studio-bg px-4 py-8"
    >
      <section className="w-full max-w-md rounded-3xl border border-studio-border bg-studio-surface px-6 py-10 text-center shadow-xl sm:px-10">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-studio-accent/25 bg-studio-accent/10">
          <LoaderCircle
            className="h-9 w-9 text-studio-accent motion-safe:animate-spin"
            aria-hidden="true"
          />
        </div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-studio-accent">
          StudioPulse
        </p>
        <h1 className="mt-3 text-xl font-bold text-studio-ink">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-studio-muted">{description}</p>
        <p className="mt-6 text-xs text-studio-muted">
          Please keep this page open while the request completes.
        </p>
      </section>
    </main>
  );
}
