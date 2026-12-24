"use client";

import type { GraphDateRange } from "@/lib/graphDateRange";

interface GraphRangeButtonsProps {
  value: GraphDateRange;
  onChange: (next: GraphDateRange) => void;
  includeAll?: boolean;
}

const OPTIONS: readonly { id: GraphDateRange; label: string }[] = [
  { id: "7d", label: "7 Days" },
  { id: "28d", label: "28 Days" },
  { id: "all", label: "All" },
];

export function GraphRangeButtons({
  value,
  onChange,
  includeAll = true,
}: Readonly<GraphRangeButtonsProps>) {
  const visibleOptions = includeAll ? OPTIONS : OPTIONS.filter((opt) => opt.id !== "all");

  return (
    <div
      role="group"
      aria-label="Graph date range"
      className="inline-flex items-center rounded-xl border border-studio-border bg-studio-bg p-0.5 gap-0.5"
    >
      {visibleOptions.map((option) => {
        const active = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
              active
                ? "bg-studio-accent text-studio-accent-ink shadow-sm"
                : "text-studio-muted hover:text-studio-ink"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
