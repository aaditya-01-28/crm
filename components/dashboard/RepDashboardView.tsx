"use client";

import React, { useState } from "react";
import Link from "next/link";
import { LeadDetailModal } from "@/components/leads/LeadDetailModal";
import {
  PhoneCall,
  Phone,
  Clock,
  Calendar,
  DollarSign,
  TrendingUp,
  MessageCircle,
  Play,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Building2,
  User,
} from "lucide-react";
import { KpiCard } from "./KpiCard";
import { formatCurrency, formatDateTime, buildTelLink, buildWALink, WA_PITCH } from "@/lib/utils";
import { useSession } from "@/components/layout/SessionProvider";
import { toast } from "sonner";

interface RepDashboardViewProps {
  metrics: any;
  period: "all" | "today" | "yesterday" | "week" | "month" | "custom" | string;
  periodLabel?: string;
}

export function RepDashboardView({ metrics, period, periodLabel }: RepDashboardViewProps) {
  const { userName, userEmail, userPhone } = useSession();
  const {
    queueRemainingCount = 0,
    totalCalls = 0,
    connectedCalls = 0,
    connectRate = 0,
    interestedCalls = 0,
    interestedRate = 0,
    talkTimeMins = 0,
    todayCallbacksCount = 0,
    todayDemosCount = 0,
    todayDemosDoneCount = 0,
    overdueTasksCount = 0,
    activeDealsCount = 0,
    activePipelineValue = 0,
    wonDealsCount = 0,
    wonRevenueInPeriod = 0,
    allTimeWonDealsCount = 0,
    allTimeWonRevenue = 0,
    recentWonDeals = [],
    dispositionMap = {},
    todayAgenda = [],
    recentDeals = [],
    recentCalls = [],
  } = metrics || {};

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);

  async function handlePushToDial(phoneNumber: string, leadId?: string, contactName?: string, companyName?: string) {
    if (!phoneNumber) return;
    try {
      const res = await fetch("/api/telephony/push-to-dial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          phoneNumber,
          contactName,
          companyName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to trigger Textora Dialer");
        return;
      }
      toast.success(`📲 Calling ${phoneNumber} via your paired Textora Dialer phone!`);
    } catch {
      toast.error("Network error triggering call");
    }
  }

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
      {/* Hero Action Banner — Fast Call Console Trigger */}
      <div className="bg-[var(--bg-surface-1)] text-[var(--text-primary)] rounded-xl p-6 border border-[var(--border-hairline)] border-l-4 border-l-[var(--accent)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:shadow-none flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-medium border border-emerald-500/20">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
            Calling Console
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Dialer Queue
          </h2>
          <p className="text-sm text-[var(--text-secondary)] tabular-nums">
            <strong className="text-[var(--accent)] font-semibold">{queueRemainingCount} assigned leads</strong> waiting in your dialer queue.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/dialer"
            className="flex items-center gap-2 px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] rounded-lg font-medium text-sm transition-colors duration-150"
          >
            <Play className="w-4 h-4 fill-current" strokeWidth={1.5} />
            Resume Calling Queue
          </Link>
          <Link
            href="/agenda"
            className="flex items-center gap-2 px-4 py-2.5 bg-[var(--bg-surface-2)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] rounded-lg font-medium text-sm transition-colors duration-150 border border-[var(--border-hairline)]"
          >
            <Calendar className="w-4 h-4 text-[var(--text-muted)]" strokeWidth={1.5} />
            View Agenda
          </Link>
        </div>
      </div>

      {/* Key Performance Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Queue Pending"
          value={queueRemainingCount}
          subValue="Leads ready to call"
          icon={PhoneCall}
          color="emerald"
          badge="Direct Dialer"
        />

        <KpiCard
          label={`Calls ${activePeriodLabel}`}
          value={totalCalls}
          subValue={`${connectedCalls} connected (${connectRate}% pickup)`}
          icon={Phone}
          color="blue"
          badge={interestedCalls > 0 ? `${interestedCalls} Interested (${interestedRate}%)` : `Talk: ${talkTimeMins} mins`}
        />

        <KpiCard
          label="Callbacks & Demos"
          value={todayCallbacksCount + todayDemosCount + todayDemosDoneCount}
          subValue={
            overdueTasksCount > 0
              ? `${overdueTasksCount} overdue follow-up(s)`
              : todayDemosDoneCount > 0
              ? `${todayDemosDoneCount} demo(s) completed today`
              : "All follow-ups on track"
          }
          icon={Calendar}
          color={overdueTasksCount > 0 ? "rose" : todayDemosDoneCount > 0 ? "emerald" : "amber"}
          badge={
            todayDemosDoneCount > 0
              ? `${todayDemosDoneCount} Done · ${todayDemosCount} Pending`
              : `${todayDemosCount} Demos Scheduled`
          }
        />

        <KpiCard
          label={`Won Revenue (${activePeriodLabel})`}
          value={formatCurrency(
            period === "all"
              ? (allTimeWonRevenue > 0 ? allTimeWonRevenue : wonRevenueInPeriod)
              : wonRevenueInPeriod
          )}
          subValue={
            wonDealsCount > 0
              ? `${wonDealsCount} deal(s) closed won`
              : allTimeWonDealsCount > 0
              ? `0 in period • Lifetime: ${allTimeWonDealsCount} won (${formatCurrency(allTimeWonRevenue)})`
              : "0 closed won deals"
          }
          icon={DollarSign}
          color="purple"
          badge={
            allTimeWonRevenue > 0
              ? `All-Time Won: ${formatCurrency(allTimeWonRevenue)}`
              : `Pipeline in Play: ${formatCurrency(activePipelineValue)}`
          }
        />
      </div>

      {/* 2-Column Operational Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Today's Actionable Agenda & Pipeline */}
        <div className="lg:col-span-2 space-y-6">
          {/* Today's Agenda & Callbacks Checklist */}
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] shadow-xs overflow-hidden">
            <div className="p-5 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[var(--accent)]" />
                  Today's Scheduled Tasks & Callbacks
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  High-priority meetings and promised callbacks scheduled for today
                </p>
              </div>
              <Link
                href="/agenda"
                className="text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] flex items-center gap-1"
              >
                View all <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="p-5">
              {todayAgenda.length === 0 ? (
                <div className="text-center py-8 text-[var(--text-muted)]">
                  <CheckCircle2 className="w-10 h-10 mx-auto mb-2 text-emerald-500/60" />
                  <p className="text-sm font-semibold text-[var(--text-secondary)]">No pending follow-ups for today!</p>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Good job! Focus on calling fresh leads in your dialer queue.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {todayAgenda.map((task: any) => {
                    const telLink = buildTelLink(task.lead?.phoneNumber || "");
                    const waLink = buildWALink(task.lead?.phoneNumber || "", {
                      repName: userName,
                      repEmail: userEmail,
                      repPhone: userPhone,
                      contactName: task.lead?.contactName,
                    });
                    const targetLeadId = task.leadId || task.lead?.id;

                    return (
                      <div
                        key={task.id}
                        onClick={() => targetLeadId && setSelectedLeadId(targetLeadId)}
                        className={`py-3 px-3 -mx-3 rounded-xl flex items-center justify-between gap-3 transition ${
                          targetLeadId
                            ? "hover:bg-[var(--bg-surface-2)] cursor-pointer group"
                            : ""
                        }`}
                      >
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                task.status === "completed"
                                  ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                  : task.taskType === "product_demo"
                                  ? "bg-purple-100 text-purple-700 border border-purple-200"
                                  : "bg-blue-100 text-blue-700 border border-blue-200"
                              }`}
                            >
                              {task.status === "completed"
                                ? "Demo Done ✅"
                                : task.taskType === "product_demo"
                                ? "Product Demo"
                                : "Callback"}
                            </span>
                            <span className="text-xs font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent-hover)] transition">
                              {task.lead?.companyName || task.lead?.contactName || "Lead Contact"}
                            </span>
                            {targetLeadId && (
                              <span className="text-[10px] text-[var(--accent)] font-medium opacity-0 group-hover:opacity-100 transition hidden sm:inline-flex items-center gap-0.5">
                                Open dossier →
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--text-muted)] flex items-center gap-2">
                            <span>🕒 {task.scheduledTime ? formatDateTime(task.scheduledTime) : "Pending Date Confirmation"}</span>
                            {task.lead?.businessVertical && (
                              <span>• {task.lead.businessVertical}</span>
                            )}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePushToDial(
                                task.lead?.phoneNumber,
                                targetLeadId,
                                task.lead?.contactName,
                                task.lead?.companyName
                              );
                            }}
                            className="p-2 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-xl transition border border-emerald-200 cursor-pointer"
                            title="Call Lead via Textora Dialer Phone"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={waLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-2 text-green-700 bg-green-50 hover:bg-green-100 rounded-xl transition border border-green-200"
                            title="WhatsApp Pitch"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* My Active Deals in Play */}
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] shadow-xs p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-[var(--accent)]" />
                  My Active Deals in Pipeline
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Deals in quote or negotiation stages awaiting closure
                </p>
              </div>
              <Link
                href="/pipeline"
                className="text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] flex items-center gap-1"
              >
                Kanban Pipeline <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {recentDeals.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                No active deals in negotiation. Create a deal when a lead expresses buying interest!
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {recentDeals.map((deal: any) => (
                  <div key={deal.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">
                        {deal.lead?.companyName || deal.lead?.contactName || "Client"}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {deal.serviceType} • Quoted: <strong>{formatCurrency(deal.quotedPrice)}</strong>
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                      {deal.stage.replace(/_/g, " ")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* My Closed Won Deals */}
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] shadow-xs p-5">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                  My Closed Won Deals ({recentWonDeals.length})
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Deals you have successfully converted and closed
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Total: {formatCurrency(allTimeWonRevenue || wonRevenueInPeriod)}
                </span>
                <Link
                  href="/pipeline"
                  className="text-xs font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] flex items-center gap-1"
                >
                  Pipeline <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {recentWonDeals.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                No closed won deals recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {recentWonDeals.map((deal: any) => {
                  const targetLeadId = deal.leadId;
                  const waLink = buildWALink(deal.phoneNumber, {
                    repName: userName,
                    repEmail: userEmail,
                    repPhone: userPhone,
                    contactName: deal.contactName,
                  });

                  return (
                    <div key={deal.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {deal.companyName || deal.contactName || "Client"}
                          </p>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                            CLOSED WON
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5 flex items-center gap-2 flex-wrap">
                          <span>{deal.serviceType || "Messaging Solution"}</span>
                          <span>• Quoted: <strong className="text-emerald-700 font-semibold">{formatCurrency(deal.quotedPrice)}</strong></span>
                          {deal.contactName && <span>• {deal.contactName}</span>}
                        </p>
                        {deal.opsApprovalStatus === "approved" ? (
                          <span className="text-[10px] text-[var(--accent)] font-medium inline-flex items-center gap-1 mt-0.5">
                            <CheckCircle2 className="w-3 h-3" />
                            Payment Approved ({formatCurrency(deal.paymentAmount || deal.quotedPrice)})
                          </span>
                        ) : deal.opsApprovalStatus === "pending_verification" ? (
                          <span className="text-[10px] text-amber-700 font-medium inline-flex items-center gap-1 mt-0.5">
                            🕒 Payment Pending Ops Verification ({formatCurrency(deal.paymentAmount || deal.quotedPrice)})
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {deal.phoneNumber && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handlePushToDial(
                                  deal.phoneNumber,
                                  targetLeadId,
                                  deal.contactName,
                                  deal.companyName
                                )
                              }
                              className="p-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition border border-emerald-200 cursor-pointer"
                              title="Call Lead"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </button>
                            <a
                              href={waLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 text-green-700 bg-green-50 hover:bg-green-100 rounded-lg transition border border-green-200"
                              title="WhatsApp Pitch"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          </>
                        )}
                        <Link
                          href="/pipeline"
                          className="text-xs font-semibold text-[var(--accent)] hover:text-emerald-800 px-2 py-1"
                        >
                          View →
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Outcomes & Activity */}
        <div className="space-y-6">
          {/* My Call Dispositions Today */}
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] shadow-xs p-5">
            <h3 className="text-base font-bold text-[var(--text-primary)] mb-1">
              Call Outcomes ({activePeriodLabel})
            </h3>
            <p className="text-xs text-[var(--text-muted)] mb-4">
              Distribution of dispositions recorded across your dials
            </p>

            {/* High-Level Interested Pipeline Banner */}
            <div className="bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-xl p-3.5 mb-4 flex items-center justify-between">
              <div>
                <span className="text-xs font-medium text-[var(--text-primary)] block">
                  Interested Prospects ({activePeriodLabel})
                </span>
                <span className="text-xs text-[var(--text-muted)]">
                  Callbacks + Demos Booked + Future Requirements
                </span>
              </div>
              <div className="text-right">
                <span className="text-lg font-medium text-[var(--text-primary)] block leading-tight tabular-nums">
                  {interestedCalls} Leads
                </span>
                <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 inline-block mt-1 tabular-nums">
                  {interestedRate}% conversion
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {[
                { label: "Connected Calls", count: dispositionMap["Connected"] || 0, color: "bg-emerald-500" },
                { label: "Ringing No Response (RNR)", count: dispositionMap["RNR"] || 0, color: "bg-amber-400" },
                { label: "Callbacks Promised", count: dispositionMap["Callback"] || 0, color: "bg-blue-500" },
                { label: "Demo Scheduled", count: dispositionMap["Demo Scheduled"] || 0, color: "bg-purple-500" },
                { label: "Future Requirement", count: dispositionMap["Future Requirement"] || 0, color: "bg-sky-500" },
                {
                  label: "Already Using Our Service",
                  count:
                    (dispositionMap["Already Using Our Service"] || 0) +
                    (dispositionMap["Already Using"] || 0),
                  color: "bg-teal-500",
                },
                {
                  label: "Already Purchased / Other Company",
                  count: dispositionMap["Already Purchased or Using Other Company Service"] || 0,
                  color: "bg-orange-500",
                },
                { label: "Not Interested", count: dispositionMap["Not Interested"] || 0, color: "bg-gray-400" },
                { label: "Invalid Number", count: dispositionMap["Invalid"] || 0, color: "bg-rose-400" },
              ].map((item) => {
                const percent = totalCalls > 0 ? Math.round((item.count / totalCalls) * 100) : 0;
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-[var(--text-secondary)]">{item.label}</span>
                      <span className="text-[var(--text-muted)] font-semibold">
                        {item.count} ({percent}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[var(--bg-surface-2)] rounded-full overflow-hidden">
                      <div
                        className={`h-full ${item.color} rounded-full transition-[width] duration-300`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Dials Feed */}
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] shadow-xs p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-[var(--text-primary)]">Recent Activity</h3>
              <Link href="/calls" className="text-xs font-semibold text-[var(--accent)] hover:underline">
                Call history
              </Link>
            </div>

            {recentCalls.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">No calls recorded yet for this period.</p>
            ) : (
              <div className="space-y-3">
                {recentCalls.slice(0, 5).map((log: any) => (
                  <div key={log.id} className="text-xs p-2.5 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {log.lead?.companyName || log.lead?.contactName || log.lead?.phoneNumber}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">{formatDateTime(log.callTimestamp)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-emerald-700 text-[11px]">{log.disposition}</span>
                      {log.remark && (
                        <span className="text-[var(--text-muted)] truncate" title={log.remark}>
                          • "{log.remark}"
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {selectedLeadId && (
        <LeadDetailModal
          leadId={selectedLeadId}
          onClose={() => setSelectedLeadId(null)}
        />
      )}
    </div>
  );
}
