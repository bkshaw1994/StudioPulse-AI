"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import type { ChannelDiagnosticItem } from "@/lib/instagramAnalytics";

export function ChannelDiagnosticsGrid({
  items,
  actionTextClassName = "text-studio-accent",
  recommendationLabel = "Fix:",
}: Readonly<{
  items: ChannelDiagnosticItem[];
  actionTextClassName?: string;
  recommendationLabel?: string;
}>) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {items.map((item, idx) => (
        <div
          key={`${item.area}-${idx}`}
          className={`rounded-xl border p-4 space-y-2 ${
            item.severity === "high"
              ? "border-studio-rose/40 bg-studio-rose/5"
              : item.severity === "medium"
              ? "border-studio-amber/40 bg-studio-amber/5"
              : "border-studio-emerald/40 bg-studio-emerald/5"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-studio-ink inline-flex items-center gap-1.5">
              {item.severity === "good" ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-studio-emerald shrink-0" />
              ) : (
                <AlertTriangle
                  className={`h-3.5 w-3.5 shrink-0 ${
                    item.severity === "high" ? "text-studio-rose" : "text-studio-amber"
                  }`}
                />
              )}
              {item.area}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                item.severity === "high"
                  ? "bg-studio-rose/15 text-studio-rose"
                  : item.severity === "medium"
                  ? "bg-studio-amber/15 text-studio-amber"
                  : "bg-studio-emerald/15 text-studio-emerald"
              }`}
            >
              {item.severity === "good" ? "Healthy" : `${item.severity} priority`}
            </span>
          </div>
          <p className="text-xs text-studio-ink/90">{item.finding}</p>
          <p className="text-xs text-studio-muted">
            <strong className="text-studio-ink">{recommendationLabel}</strong> {item.recommendation}
          </p>
          {item.actionHref && item.actionLabel && (
            <Link
              href={item.actionHref}
              className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline pt-1 ${actionTextClassName}`}
            >
              {item.actionLabel}
              <ArrowRight className="h-3 w-3" />
            </Link>
          )}
        </div>
      ))}
    </div>
  );
}
