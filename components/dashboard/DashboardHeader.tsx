"use client";

import React from "react";
import { Calendar, User, RefreshCw, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type DashboardPeriod = "all" | "today" | "yesterday" | "week" | "30d" | "month" | "last_month" | "custom";

interface TeamMember {
  id: string;
  fullName: string;
  role: string;
  email: string;
}

interface DashboardHeaderProps {
  userName: string;
  userRole: string;
  period: DashboardPeriod;
  onPeriodChange: (p: DashboardPeriod) => void;
  customDateFrom?: string;
  onCustomDateFromChange?: (date: string) => void;
  customDateTo?: string;
  onCustomDateToChange?: (date: string) => void;
  selectedUserId: string | null;
  onUserChange: (id: string | null) => void;
  teamMembers: TeamMember[];
  canFilterUser: boolean;
  onRefresh: () => void;
  isRefreshing?: boolean;
}

const ROLE_BADGES: Record<string, { label: string; style: string }> = {
  super_admin: {
    label: "Super admin",
    style: "bg-[var(--bg-surface-2)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
  },
  sales_manager: {
    label: "Sales manager",
    style: "bg-[var(--bg-surface-2)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
  },
  sales_rep: {
    label: "Sales representative",
    style: "bg-[var(--accent-soft)] text-[var(--accent)] border-emerald-500/20",
  },
  accounts_ops: {
    label: "Accounts & ops",
    style: "bg-[var(--bg-surface-2)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
  },
};

export function DashboardHeader({
  userName,
  userRole,
  period,
  onPeriodChange,
  customDateFrom = "",
  onCustomDateFromChange,
  customDateTo = "",
  onCustomDateToChange,
  selectedUserId,
  onUserChange,
  teamMembers,
  canFilterUser,
  onRefresh,
  isRefreshing = false,
}: DashboardHeaderProps) {
  const roleBadge = ROLE_BADGES[userRole] || {
    label: userRole,
    style: "bg-[var(--bg-surface-2)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
  };

  const selectedMember = teamMembers.find((m) => m.id === selectedUserId);

  return (
    <div className="bg-[var(--bg-surface-1)] rounded-xl border border-[var(--border-hairline)] p-5 mb-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
      <div className="space-y-1.5 shrink-0">
        <div className="flex items-center gap-2">
          <span className={cn("text-xs font-medium px-2 py-0.5 rounded-md border", roleBadge.style)}>
            {roleBadge.label}
          </span>
          <span className="text-xs text-[var(--text-muted)]">Operations overview</span>
        </div>
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Dashboard
          </h1>
          <span className="text-sm text-[var(--text-muted)]">{userName}</span>
        </div>
        {selectedMember && (
          <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5 font-medium mt-1">
            <span>
              Viewing: <strong className="font-medium text-[var(--text-primary)]">{selectedMember.fullName}</strong>{" "}
              <span className="text-xs font-medium px-1.5 py-0.5 rounded border bg-[var(--bg-surface-1)] text-[var(--text-secondary)] border-[var(--border-hairline)]">
                {selectedMember.role === "sales_manager" ? "Manager" : "Rep"}
              </span>
            </span>
            <button
              onClick={() => onUserChange(null)}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] ml-1 p-0.5 cursor-pointer transition-colors"
              title="Clear user filter"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap justify-start xl:justify-end">
        {canFilterUser && (
          <div className="flex items-center gap-1.5 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg px-2.5 h-9 text-xs">
            <User className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <select
              value={selectedUserId || "all"}
              onChange={(e) => onUserChange(e.target.value === "all" ? null : e.target.value)}
              className="bg-transparent font-medium text-[var(--text-primary)] outline-none cursor-pointer text-xs pr-1"
              title="Filter statistics by employee"
            >
              <option value="all">All team members</option>
              {teamMembers.some((m) => m.role === "sales_manager") && (
                <optgroup label="Sales managers">
                  {teamMembers
                    .filter((m) => m.role === "sales_manager")
                    .map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.fullName} (Manager)
                      </option>
                    ))}
                </optgroup>
              )}
              {teamMembers.some((m) => m.role === "sales_rep") && (
                <optgroup label="Sales representatives">
                  {teamMembers
                    .filter((m) => m.role === "sales_rep")
                    .map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.fullName} (Rep)
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
          </div>
        )}

        <div className="flex items-center gap-1.5 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg px-2.5 h-9 text-xs">
          <Calendar className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          <select
            value={period}
            onChange={(e) => onPeriodChange(e.target.value as DashboardPeriod)}
            className="bg-transparent font-medium text-[var(--text-primary)] outline-none cursor-pointer text-xs pr-1"
            title="Filter statistics by period"
          >
            <option value="all">All time</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="week">Last 7 Days (7D)</option>
            <option value="30d">Last 30 Days (30D)</option>
            <option value="month">This Month (MTD)</option>
            <option value="last_month">Last Month</option>
            <option value="custom">Custom Date Range</option>
          </select>
        </div>

        {period === "custom" && (
          <div className="flex items-center gap-1.5 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg px-2.5 h-9 text-xs">
            <span className="text-[11px] font-medium text-[var(--text-muted)]">From</span>
            <input
              type="date"
              value={customDateFrom}
              onChange={(e) => onCustomDateFromChange?.(e.target.value)}
              className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded px-2 py-0.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
            />
            <span className="text-[11px] font-medium text-[var(--text-muted)]">To</span>
            <input
              type="date"
              value={customDateTo}
              onChange={(e) => onCustomDateToChange?.(e.target.value)}
              className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded px-2 py-0.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] cursor-pointer"
            />
          </div>
        )}

        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className="h-9 w-9 inline-flex items-center justify-center text-[var(--text-secondary)] bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-lg hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] transition disabled:opacity-50 cursor-pointer shrink-0"
          title="Refresh dashboard stats"
        >
          <RefreshCw className={cn("w-4 h-4", isRefreshing && "animate-spin text-[var(--accent)]")} />
        </button>
      </div>
    </div>
  );
}
