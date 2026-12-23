"use client";

import type { ReactNode } from "react";

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
  tone?: "accent" | "amber" | "emerald" | "pulse" | "fuchsia";
}

interface SegmentedTabsProps<T extends string> {
  label: string;
  items: readonly SegmentedTabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  fullWidthOnMobile?: boolean;
}

const ACTIVE_TONE_CLASS: Record<NonNullable<SegmentedTabItem<string>["tone"]>, string> = {
  accent: "bg-studio-accent text-studio-accent-ink",
  amber: "bg-studio-amber text-studio-accent-ink",
  emerald: "bg-studio-emerald text-studio-accent-ink",
  pulse: "bg-studio-pulse text-studio-accent-ink",
  fuchsia: "bg-fuchsia-600 text-white",
};

export function SegmentedTabs<T extends string>({
  label,
  items,
  value,
  onChange,
  fullWidthOnMobile = false,
}: Readonly<SegmentedTabsProps<T>>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`${
        fullWidthOnMobile ? "flex flex-wrap sm:inline-flex w-full sm:w-auto" : "inline-flex flex-wrap"
      } rounded-2xl border border-studio-border bg-studio-surface p-1 gap-1`}
    >
      {items.map((item) => {
        const active = item.id === value;
        const activeClass = ACTIVE_TONE_CLASS[item.tone ?? "accent"];
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              active ? activeClass : "text-studio-muted hover:text-studio-ink"
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge !== null && (
              <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] font-bold">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
