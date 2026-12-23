"use client";

import type { ReactNode } from "react";

export interface MetricSummaryItem {
  label: string;
  value: string;
  sub?: string;
  icon?: ReactNode;
  valueClassName?: string;
}

interface MetricSummaryGridProps {
  items: readonly MetricSummaryItem[];
  columns?: 4 | 5 | 6;
}

const GRID_CLASS: Record<4 | 5 | 6, string> = {
  4: "grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 lg:grid-cols-4",
  5: "grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5",
  6: "grid grid-cols-1 min-[420px]:grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6",
};

export function MetricSummaryGrid({
  items,
  columns = 5,
}: Readonly<MetricSummaryGridProps>) {
  return (
    <div className={GRID_CLASS[columns]}>
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-2xl border border-studio-border bg-studio-surface p-3.5"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-studio-muted">
            <span className="truncate">{item.label}</span>
            {item.icon}
          </div>
          <p
            className={`mt-1 text-lg sm:text-xl font-bold font-mono ${
              item.valueClassName ?? "text-studio-ink"
            }`}
          >
            {item.value}
          </p>
          {item.sub && <p className="mt-0.5 text-[11px] text-studio-muted truncate">{item.sub}</p>}
        </div>
      ))}
    </div>
  );
}
