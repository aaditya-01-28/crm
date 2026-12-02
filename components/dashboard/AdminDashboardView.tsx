"use client";

import React from "react";
import Link from "next/link";
import {
  DollarSign,
  TrendingUp,
  Award,
  Users,
  Database,
  Phone,
  BarChart3,
  CreditCard,
  UserCheck,
  CheckCircle2,
  FileSpreadsheet,
  ArrowRight,
  ShieldAlert,
  Flame,
  PieChart,
} from "lucide-react";
import { KpiCard } from "./KpiCard";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface AdminDashboardViewProps {
  metrics: any;
  period: "today" | "yesterday" | "week" | "month" | "custom" | string;
  periodLabel?: string;
  onSelectRep?: (repId: string) => void;
  selectedRepId?: string | null;
}

export function AdminDashboardView({
  metrics,
  period,
  periodLabel,
  onSelectRep,
  selectedRepId,
}: AdminDashboardViewProps) {
  const [roleFilter, setRoleFilter] = React.useState<"all" | "sales_manager" | "sales_rep">("all");

  const {
    verifiedRevenue = 0,
    wonRevenueInPeriod = 0,
    activePipelineValue = 0,
    activeDealsCount = 0,
    wonDealsCount = 0,
    winRate = 0,
    allTimeWonDealsCount = 0,
    allTimeWonRevenue = 0,
    allTimeVerifiedRevenue = 0,
    allTimePendingRevenue = 0,
    recentWonDeals = [],
    totalCalls = 0,
    connectRate = 0,
    interestedCalls = 0,
    interestedRate = 0,
    talkTimeMins = 0,
    totalLeadsCount = 0,
    unassignedLeadsCount = 0,
    leaderboard = [],
    leadsBySource = [],
    leadsByStatus = [],
    recentCalls = [],
    pendingPaymentsCount = 0,
    pendingPaymentsValue = 0,
  } = metrics || {};

  const managerCount = leaderboard.filter((r: any) => r.repRole === "sales_manager").length;
  const repCount = leaderboard.filter((r: any) => r.repRole !== "sales_manager").length;
  const filteredLeaderboard = leaderboard.filter((r: any) => {
    if (roleFilter === "sales_manager") return r.repRole === "sales_manager";
    if (roleFilter === "sales_rep") return r.repRole !== "sales_manager";
    return true;
  });

  const activePeriodLabel =
    periodLabel ||
    (period === "all"
      ? "All Time"
      : period === "today"
      ? "Today"
      : period === "yesterday"
      ? "Yesterday"
      : period === "week"
      ? "Last 7 Days"
      : period === "30d"
      ? "Last 30 Days"
      : period === "month"
      ? "This Month"
      : period === "last_month"
      ? "Last Month"
      : "Custom Range");

  return (
    <div className="space-y-6">
      {/* 💳 Executive Financial & Growth KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label={`Revenue Inflow (${activePeriodLabel})`}
          value={formatCurrency(
            period === "all"
              ? (allTimeWonRevenue > 0 ? allTimeWonRevenue : wonRevenueInPeriod)
              : (verifiedRevenue > 0 ? verifiedRevenue : wonRevenueInPeriod)
          )}
          subValue={
            wonDealsCount > 0
              ? `${wonDealsCount} deal(s) won (${formatCurrency(wonRevenueInPeriod)})`
              : allTimeWonDealsCount > 0
              ? `0 in period • Lifetime: ${allTimeWonDealsCount} won (${formatCurrency(allTimeWonRevenue)})`
              : "0 closed deal(s) won"
          }
          icon={DollarSign}
          color="emerald"
          badge={
            pendingPaymentsValue > 0
              ? `Pending Ops: ${formatCurrency(pendingPaymentsValue)}`
              : allTimeWonRevenue > 0
              ? `All-Time Won: ${formatCurrency(allTimeWonRevenue)}`
              : `Won Volume: ${formatCurrency(wonRevenueInPeriod)}`
          }
        />

        <KpiCard
          label="Open Pipeline Value"
          value={formatCurrency(activePipelineValue)}
          subValue={`${activeDealsCount} live quotes in negotiation`}
          icon={TrendingUp}
          color="blue"
          badge={`Avg Ticket: ${activeDealsCount > 0 ? formatCurrency(Math.round(activePipelineValue / activeDealsCount)) : "₹0"}`}
        />

        <KpiCard
          label="Executive Win Rate"
          value={`${winRate}%`}
          subValue={`${wonDealsCount} won / ${wonDealsCount + (metrics.lostDealsCount || 0)} decided`}
          icon={Award}
          color="purple"
          badge="Conversion Efficiency"
        />

        <KpiCard
          label={selectedRepId ? "Assigned Leads" : "Total Database Leads"}
          value={totalLeadsCount}
          subValue={
            selectedRepId
              ? "Leads assigned to selected rep"
              : unassignedLeadsCount > 0
              ? `${unassignedLeadsCount} unassigned in pool`
              : "All leads assigned to reps"
          }
          icon={Database}
          color={unassignedLeadsCount > 0 ? "amber" : "indigo"}
          badge={selectedRepId ? `Rep Dials: ${totalCalls}` : `Team Dials: ${totalCalls}`}
        />
      </div>

      {/* Executive Control Center & Quick Actions */}
      <div className="bg-[var(--bg-surface-1)] text-[var(--text-primary)] rounded-xl p-5 border border-[var(--border-hairline)] border-l-4 border-l-[var(--accent)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2 text-[var(--text-primary)]">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
            Executive Quick Controls
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Manage sales operations, audit team allocations, and verify incoming receipts
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/team"
            className="px-3.5 py-2 bg-[var(--bg-surface-2)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] text-xs font-medium rounded-lg border border-[var(--border-hairline)] transition-colors duration-150 flex items-center gap-2"
          >
            <Users className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.5} />
            Manage Team
          </Link>
          <Link
            href="/leads"
            className="px-3.5 py-2 bg-[var(--bg-surface-2)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] text-xs font-medium rounded-lg border border-[var(--border-hairline)] transition-colors duration-150 flex items-center gap-2"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.5} />
            Import &amp; Leads
          </Link>
          <Link
            href="/reports"
            className="px-3.5 py-2 bg-[var(--bg-surface-2)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] text-xs font-medium rounded-lg border border-[var(--border-hairline)] transition-colors duration-150 flex items-center gap-2"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.5} />
            EOD Reports
          </Link>
          <Link
            href="/payments"
            className="px-3.5 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-xs font-medium rounded-lg transition-colors duration-150 flex items-center gap-2 tabular-nums"
          >
            <CreditCard className="w-3.5 h-3.5" strokeWidth={1.5} />
            Payments ({pendingPaymentsCount} pending)
          </Link>
        </div>
      </div>

      {/* 🏆 Sales Organization Leaderboard */}
      <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] shadow-xs overflow-hidden">
        <div className="p-5 border-b border-[var(--border-hairline)] flex items-center justify-between flex-wrap gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              Workforce Conversion & Leaderboard ({activePeriodLabel})
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Live ranking of sales representatives & managers by output volume, call talk time, and deal closures
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Role Filter Tabs (All / Level 2 Managers / Level 1 Reps) */}
            <div className="flex items-center bg-[var(--bg-surface-2)] p-0.5 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setRoleFilter("all")}
                className={`px-2.5 py-1 rounded-lg transition ${
                  roleFilter === "all"
                    ? "bg-[var(--bg-surface-1)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                All Team ({leaderboard.length})
              </button>
              <button
                type="button"
                onClick={() => setRoleFilter("sales_manager")}
                className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1.5 ${
                  roleFilter === "sales_manager"
                    ? "bg-[var(--bg-surface-1)] text-blue-800 shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                Level 2 Managers ({managerCount})
              </button>
              <button
                type="button"
                onClick={() => setRoleFilter("sales_rep")}
                className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1.5 ${
                  roleFilter === "sales_rep"
                    ? "bg-[var(--bg-surface-1)] text-emerald-800 shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Level 1 Reps ({repCount})
              </button>
            </div>

            {selectedRepId && onSelectRep && (
              <button
                onClick={() => onSelectRep("")}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 px-3 py-1.5 rounded-xl border border-indigo-200"
              >
                Reset to All Team View
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-surface-2)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-medium">
              <tr>
                <th className="px-5 py-3">Team Member / Role</th>
                <th className="px-4 py-3">Total Calls</th>
                <th className="px-4 py-3">Talk Time</th>
                <th className="px-4 py-3">Interested</th>
                <th className="px-4 py-3">Demos Booked</th>
                <th className="px-4 py-3">Deals Won</th>
                <th className="px-5 py-3">Won Revenue</th>
                <th className="px-4 py-3 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filteredLeaderboard.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-[var(--text-muted)]">
                    No team members recorded for this filter.
                  </td>
                </tr>
              ) : (
                filteredLeaderboard.map((rep: any, idx: number) => {
                  const isTop = idx === 0 && rep.totalCalls > 0;
                  const isSelected = selectedRepId === rep.repId;
                  const isManager = rep.repRole === "sales_manager";

                  return (
                    <tr
                      key={rep.repId}
                      className={`hover:bg-[var(--bg-surface-2)] transition ${
                        isSelected ? "bg-indigo-50/50" : ""
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] shrink-0 ${
                              idx === 0
                                ? "bg-amber-100 text-amber-800 border border-amber-300"
                                : "bg-[var(--bg-surface-2)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                              {rep.repName}
                              {isTop && <Flame className="w-3.5 h-3.5 text-orange-500 fill-orange-500" />}
                            </span>
                            {isManager ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                                Level 2 • Manager
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Level 1 • Rep
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-semibold text-[var(--text-primary)]">
                        {rep.totalCalls} dials
                      </td>

                      <td className="px-4 py-3.5 text-[var(--text-secondary)] font-medium">
                        {rep.talkTimeFormatted || (rep.talkTimeMins ? `${rep.talkTimeMins} mins` : "0m 0s")}
                      </td>

                      <td className="px-4 py-3.5 text-orange-600 font-semibold">
                        <span>{rep.interestedCalls ?? 0}</span>
                        {rep.interestedRate !== undefined && (
                          <span className="text-[11px] text-orange-500/80 ml-1.5 font-normal">
                            ({rep.interestedRate}%)
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-purple-700 font-semibold">
                        <span>{rep.demosBooked}</span>
                        {rep.demosDone > 0 && (
                          <span className="text-[11px] text-teal-700 ml-1.5 font-normal">
                            ({rep.demosDone} done)
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-emerald-700 font-semibold">
                        <div>
                          <span>{rep.wonDeals}</span>
                          {rep.allTimeWonDeals > rep.wonDeals && (
                            <span className="text-[10px] text-[var(--text-muted)] block font-normal">
                              ({rep.allTimeWonDeals} all-time)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 font-bold text-[var(--text-primary)]">
                        <div>
                          <span>{formatCurrency(rep.wonRevenue)}</span>
                          {rep.allTimeWonRevenue > rep.wonRevenue && (
                            <span className="text-[10px] text-[var(--text-muted)] block font-normal">
                              ({formatCurrency(rep.allTimeWonRevenue)} all-time)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        {onSelectRep && (
                          <button
                            onClick={() => onSelectRep(isSelected ? "" : rep.repId)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border cursor-pointer ${
                              isSelected
                                ? "bg-indigo-600 text-white border-indigo-600"
                                : isManager
                                ? "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
                                : "bg-[var(--bg-surface-1)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-2)]"
                            }`}
                          >
                            {isSelected ? "Clear" : isManager ? "Filter Manager" : "Filter Rep"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 💰 Closed Won Deals & Real Inflow Directory */}
      <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] shadow-xs overflow-hidden">
        <div className="p-5 border-b border-[var(--border-hairline)] flex items-center justify-between flex-wrap gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[var(--accent)]" />
              Real Closed Won Deals & Revenue
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Verified closed-won business and associated collections from sales conversions
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              Total Won: {allTimeWonDealsCount} deals ({formatCurrency(allTimeWonRevenue)})
            </span>
            <Link
              href="/pipeline"
              className="text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] flex items-center gap-1"
            >
              Pipeline Kanban <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {recentWonDeals.length === 0 ? (
          <div className="text-center py-10 px-4">
            <p className="text-xs text-[var(--text-muted)]">No closed won deals recorded yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-surface-2)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-medium">
                <tr>
                  <th className="px-5 py-3">Client / Company</th>
                  <th className="px-4 py-3">Service Quoted</th>
                  <th className="px-4 py-3">Deal Value</th>
                  <th className="px-4 py-3">Payment & Ops Status</th>
                  <th className="px-4 py-3">Sales Rep</th>
                  <th className="px-4 py-3">Closed Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {recentWonDeals.map((deal: any) => (
                  <tr key={deal.id} className="hover:bg-[var(--bg-surface-2)] transition">
                    <td className="px-5 py-3.5">
                      <div>
                        <span className="font-bold text-[var(--text-primary)] block">{deal.companyName || deal.contactName || "Client"}</span>
                        {deal.contactName && deal.companyName && (
                          <span className="text-[11px] text-[var(--text-muted)] block">{deal.contactName} • {deal.phoneNumber}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-[var(--text-secondary)] font-medium">
                      {deal.serviceType || "Messaging Solution"}
                    </td>
                    <td className="px-4 py-3.5 font-bold text-emerald-700">
                      {formatCurrency(deal.quotedPrice)}
                    </td>
                    <td className="px-4 py-3.5">
                      {deal.opsApprovalStatus === "approved" ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Approved ({formatCurrency(deal.paymentAmount || deal.quotedPrice)})
                        </span>
                      ) : deal.opsApprovalStatus === "pending_verification" ? (
                        <Link
                          href="/payments"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition"
                          title="Click to review in Ops Verification Queue"
                        >
                          <ShieldAlert className="w-3 h-3 text-amber-600" />
                          Pending Ops ({formatCurrency(deal.paymentAmount || deal.quotedPrice)})
                        </Link>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">Awaiting Invoice</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[var(--text-primary)] font-medium">
                      {deal.repFullName}
                    </td>
                    <td className="px-4 py-3.5 text-[var(--text-muted)]">
                      {deal.closedAt ? formatDateTime(deal.closedAt) : "Recently"}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href="/pipeline"
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        View Deal →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 2-Column Sourcing & Quality ROI Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Lead Sourcing Channel Volume */}
        <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] shadow-xs p-5">
          <h3 className="text-base font-bold text-[var(--text-primary)] mb-1">
            Lead Acquisition Channels
          </h3>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            Volume of leads acquired per distribution channel / batch origin
          </p>

          {leadsBySource.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">No lead sources recorded.</p>
          ) : (
            <div className="space-y-3">
              {leadsBySource.map((s: any) => {
                const percent = totalLeadsCount > 0 ? Math.round((s.count / totalLeadsCount) * 100) : 0;
                return (
                  <div key={s.source} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-[var(--text-primary)] font-semibold">{s.source}</span>
                      <span className="text-[var(--text-muted)]">
                        {s.count} leads ({percent}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[var(--bg-surface-2)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-[width] duration-300"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Lead Status Health Distribution */}
        <div className="bg-[var(--bg-surface-1)] rounded-xl border border-[var(--border-hairline)] shadow-xs p-5">
          <h3 className="text-base font-medium text-[var(--text-primary)] mb-1">
            Database Status Health
          </h3>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            High-level distribution of database records across current funnel statuses
          </p>

          <div className="space-y-3">
            {leadsByStatus.slice(0, 6).map((item: any) => {
              const percent = totalLeadsCount > 0 ? Math.round((item.count / totalLeadsCount) * 100) : 0;
              const isPositive = item.status === "won" || item.status === "demo_scheduled" || item.status === "deal_created";
              const isNegative = item.status === "not_interested" || item.status === "invalid" || item.status === "lost";

              return (
                <div key={item.status} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-[var(--text-primary)] capitalize font-medium">
                      {item.status.replace(/_/g, " ")}
                    </span>
                    <span className="text-[var(--text-muted)] tabular-nums">
                      {item.count} ({percent}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[var(--bg-surface-2)] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-300 ${
                        isPositive ? "bg-emerald-500" : isNegative ? "bg-rose-400" : "bg-blue-400"
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
