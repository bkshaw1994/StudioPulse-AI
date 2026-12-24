"use client";

import type { GraphDateRange } from "@/lib/graphDateRange";

interface GraphDateRangeToggleProps {
  value: GraphDateRange;
  onChange: (range: GraphDateRange) => void;
}

export function GraphDateRangeToggle({ value, onChange }: GraphDateRangeToggleProps) {
  return (
    <div
      role="group"
      aria-label="Chart upload date range"
      className="inline-flex shrink-0 rounded-lg border border-studio-border bg-studio-bg p-0.5"
    >
      {([7, 28, "all"] as const).map((range) => (
        <button
          key={range}
          type="button"
          aria-pressed={value === range}
          onClick={() => onChange(range)}
          className={`rounded-md px-2.5 py-1 text-[10px] font-semibold transition ${
            value === range
              ? "bg-studio-accent text-studio-accent-ink"
              : "text-studio-muted hover:text-studio-ink"
          }`}
        >
          {range === "all" ? "All time" : `${range} days`}
        </button>
      ))}
    </div>
  );
}
