import React from "react";
import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  label: string;
  value: string | number;
  subValue?: string;
  icon: LucideIcon;
  color?: "emerald" | "blue" | "indigo" | "amber" | "purple" | "rose" | "teal";
  badge?: string;
  onClick?: () => void;
}

const ICON_ACCENTS: Record<NonNullable<KpiCardProps["color"]>, string> = {
  emerald: "bg-[var(--accent-soft)] text-[var(--accent)]",
  blue: "bg-[var(--bg-surface-2)] text-[var(--text-secondary)]",
  indigo: "bg-[var(--bg-surface-2)] text-[var(--text-secondary)]",
  amber: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  purple: "bg-[var(--bg-surface-2)] text-[var(--text-secondary)]",
  rose: "bg-red-500/10 text-red-700 dark:text-red-400",
  teal: "bg-[var(--accent-soft)] text-[var(--accent)]",
};

export function KpiCard({
  label,
  value,
  subValue,
  icon: Icon,
  color = "emerald",
  badge,
  onClick,
}: KpiCardProps) {
  const iconStyle = ICON_ACCENTS[color] || ICON_ACCENTS.emerald;

  return (
    <div
      onClick={onClick}
      className={cn(
        "bg-[var(--bg-surface-1)] rounded-xl border border-[var(--border-hairline)] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none transition-all duration-150",
        onClick && "cursor-pointer hover:border-[var(--border-strong)] hover:shadow-sm"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--text-muted)] mb-1.5">
            {label}
          </p>
          <h3 className="text-2xl font-medium tracking-tight text-[var(--text-primary)] tabular-nums leading-none">
            {value}
          </h3>
          {subValue && (
            <p className="text-xs text-[var(--text-muted)] mt-2 flex items-center gap-1.5">
              {subValue}
            </p>
          )}
        </div>

        <div className={cn("p-2 rounded-lg shrink-0", iconStyle)}>
          <Icon className="w-4 h-4" strokeWidth={1.6} />
        </div>
      </div>

      {badge && (
        <div className="mt-3 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-muted)] tabular-nums">
          <span className="font-medium text-[var(--text-secondary)]">{badge}</span>
        </div>
      )}
    </div>
  );
}
