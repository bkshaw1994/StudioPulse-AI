"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { buildPageWindow } from "@/lib/pagination";

interface PaginationBarProps {
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  pageSize?: number;
  pageSizeOptions?: number[];
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  compact?: boolean;
}

export function PaginationBar({
  page,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  pageSize,
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
  compact = false,
}: PaginationBarProps) {
  if (totalItems === 0) return null;

  const pageNumbers = buildPageWindow(page, totalPages);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2.5 border-t border-studio-border/80 pt-3 ${
        compact ? "text-[11px]" : "text-xs"
      }`}
    >
      <div className="flex items-center gap-2 text-studio-muted font-mono">
        <span>
          Showing <strong className="text-studio-ink">{startIndex}</strong>&ndash;
          <strong className="text-studio-ink">{endIndex}</strong> of{" "}
          <strong className="text-studio-ink">{totalItems}</strong>
        </span>

        {pageSize !== undefined && pageSizeOptions && onPageSizeChange && (
          <select
            aria-label="Items per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="rounded-lg border border-studio-border bg-studio-bg px-2 py-1 text-[11px] text-studio-ink focus:border-studio-accent focus:outline-none"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt} / page
              </option>
            ))}
          </select>
        )}
      </div>

      {totalPages > 1 && (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label="Previous page"
            className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-bg px-2 py-1 text-studio-muted hover:text-studio-ink disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            {!compact && <span>Prev</span>}
          </button>

          {!compact &&
            pageNumbers.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => onPageChange(num)}
                className={`min-w-[28px] rounded-lg border px-2 py-1 font-mono text-[11px] font-semibold transition ${
                  num === page
                    ? "border-studio-accent bg-studio-accent text-studio-accent-ink"
                    : "border-studio-border bg-studio-bg text-studio-muted hover:text-studio-ink"
                }`}
              >
                {num}
              </button>
            ))}

          {compact && (
            <span className="px-2 font-mono text-[11px] text-studio-muted">
              {page}/{totalPages}
            </span>
          )}

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            aria-label="Next page"
            className="inline-flex items-center gap-1 rounded-lg border border-studio-border bg-studio-bg px-2 py-1 text-studio-muted hover:text-studio-ink disabled:opacity-40"
          >
            {!compact && <span>Next</span>}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
