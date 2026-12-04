"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationBarProps {
  page: number;
  totalPages: number;
  total: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
  pageSize?: number;
  pageSizeOptions?: number[];
  onPageSizeChange?: (nextSize: number) => void;
  className?: string;
}

export function PaginationBar({
  page,
  totalPages,
  total,
  itemLabel = "items",
  onPageChange,
  pageSize,
  pageSizeOptions = [10, 25, 50, 100],
  onPageSizeChange,
  className = "",
}: PaginationBarProps) {
  if (total === 0 || (totalPages <= 1 && !onPageSizeChange)) return null;

  return (
    <div
      className={`px-5 py-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)] ${className}`}
    >
      <div className="flex items-center gap-3">
        <span>
          Showing page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} total {itemLabel})
        </span>
        {onPageSizeChange && pageSize !== undefined && (
          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <span>Show</span>
            <select
              aria-label={`Rows per page for ${itemLabel}`}
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="px-2 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-1)] text-[var(--text-primary)] font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-1)] hover:bg-[var(--bg-surface-2)] disabled:opacity-40 disabled:cursor-not-allowed font-medium flex items-center gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Previous
        </button>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-1)] hover:bg-[var(--bg-surface-2)] disabled:opacity-40 disabled:cursor-not-allowed font-medium flex items-center gap-1 cursor-pointer"
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
