import type { CSSProperties } from "react";

interface SkeletonBlockProps {
  className: string;
  style?: CSSProperties;
}

function SkeletonBlock({ className, style }: SkeletonBlockProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-studio-elevated motion-reduce:animate-none ${className}`}
      style={style}
    />
  );
}

interface DataLoadingSkeletonProps {
  count?: number;
  variant?: "cards" | "rows";
}

export function DataLoadingSkeleton({
  count = 4,
  variant = "rows",
}: DataLoadingSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={variant === "cards" ? "grid gap-3 sm:grid-cols-3" : "space-y-3"}
    >
      <span className="sr-only">Loading data</span>
      {Array.from({ length: count }, (_, index) =>
        variant === "cards" ? (
          <div
            key={index}
            className="rounded-2xl border border-studio-border bg-studio-surface p-5"
          >
            <SkeletonBlock className="h-4 w-2/5" />
            <SkeletonBlock className="mt-4 h-8 w-1/2" />
            <SkeletonBlock className="mt-3 h-3 w-4/5" />
          </div>
        ) : (
          <div
            key={index}
            className="flex items-center gap-4 rounded-2xl border border-studio-border bg-studio-surface p-4"
          >
            <SkeletonBlock className="h-10 w-10 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <SkeletonBlock className="h-4 w-2/5" />
              <SkeletonBlock className="mt-2 h-3 w-3/4" />
            </div>
            <SkeletonBlock className="hidden h-3 w-24 sm:block" />
          </div>
        )
      )}
    </div>
  );
}

export function StudioLoadingSkeleton() {
  return (
    <main
      role="status"
      aria-busy="true"
      className="min-h-screen bg-studio-bg px-4 py-8 sm:px-6 lg:py-10"
    >
      <span className="sr-only">Loading studio data</span>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonBlock className="h-7 w-48 max-w-full" />
            <SkeletonBlock className="h-3 w-72 max-w-full" />
          </div>
          <SkeletonBlock className="h-10 w-28 shrink-0 rounded-xl" />
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="rounded-2xl border border-studio-border bg-studio-surface p-4 sm:p-5"
            >
              <SkeletonBlock className="h-3 w-2/3" />
              <SkeletonBlock className="mt-4 h-7 w-1/2" />
              <SkeletonBlock className="mt-3 h-3 w-4/5" />
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6 lg:col-span-2">
            <SkeletonBlock className="h-4 w-40" />
            <SkeletonBlock className="mt-2 h-3 w-64 max-w-full" />
            <div className="mt-6 flex h-48 items-end gap-3 rounded-xl bg-studio-bg p-4">
              {[42, 68, 50, 82, 60, 92, 72, 100, 64, 84, 55, 74].map((height, index) => (
                <SkeletonBlock
                  key={index}
                  className="flex-1 rounded-t-md rounded-b-none"
                  style={{ height: `${height}%` }}
                />
              ))}
            </div>
          </section>
          <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
            <SkeletonBlock className="h-4 w-36" />
            <div className="mt-5 space-y-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="flex items-center gap-3">
                  <SkeletonBlock className="h-9 w-9 shrink-0 rounded-full" />
                  <div className="flex-1">
                    <SkeletonBlock className="h-3 w-2/3" />
                    <SkeletonBlock className="mt-2 h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="rounded-2xl border border-studio-border bg-studio-surface p-5 sm:p-6">
          <SkeletonBlock className="h-4 w-44" />
          <div className="mt-5 space-y-3">
            {Array.from({ length: 3 }, (_, index) => (
              <div
                key={index}
                className="flex items-center gap-4 rounded-xl border border-studio-border bg-studio-bg p-4"
              >
                <SkeletonBlock className="h-12 w-12 shrink-0 rounded-lg" />
                <div className="flex-1">
                  <SkeletonBlock className="h-4 w-2/5" />
                  <SkeletonBlock className="mt-2 h-3 w-3/4" />
                </div>
                <SkeletonBlock className="hidden h-8 w-24 rounded-lg sm:block" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
