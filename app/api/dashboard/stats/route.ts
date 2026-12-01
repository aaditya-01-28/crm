import { NextRequest, NextResponse } from "next/server";
import { withClient } from "@/lib/db";
import { normalizeRole, isManagerOrAdmin, isSalesRep } from "@/lib/rbac";
import { requireActiveSession } from "@/lib/auth";
import { isValidUuid } from "@/lib/security";
import { formatDuration, getISTDateRange, interestedCallSql, dealCloseDateSql, dealTotalInclGstSql } from "@/lib/utils";
import { ensureDealSplitsTable, effectiveDealSharesCte } from "@/lib/deal-splits";

export async function GET(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tenantId = session.tenantId;
  const currentUserId = session.sub;
  const role = normalizeRole(session.role);

  const { searchParams } = new URL(request.url);
  const period = searchParams.get("period") || "today"; // "all" | "today" | "yesterday" | "week" | "month" | "this_month" | "last_month" | "custom"
  const dateFromParam = searchParams.get("dateFrom");
  const dateToParam = searchParams.get("dateTo");
  const requestedUserId = searchParams.get("userId");

  let targetUserId: string | undefined = undefined;
  if (isSalesRep(role)) {
    targetUserId = currentUserId;
  } else if (requestedUserId && requestedUserId !== "all" && requestedUserId.trim() !== "") {
    if (!isValidUuid(requestedUserId)) {
      return NextResponse.json({ error: "Invalid userId" }, { status: 400 });
    }
    targetUserId = requestedUserId.trim();
  }

  const now = new Date();
  // Calculate Date Ranges strictly anchored to Indian Standard Time (IST, UTC+05:30)
  const { startOfPeriod, endOfPeriod } = getISTDateRange(period, dateFromParam, dateToParam);

  try {
    return await withClient(async (client) => {
      // Accounts & Operations users only receive payment verification aggregates (no sales/leads/calls leakage)
      if (role === "accounts_ops") {
        const [pendingRes, periodPayRes, allPayRes] = await Promise.all([
          client.query(
            `SELECT COUNT(id)::int as count, COALESCE(SUM(final_amount), 0)::numeric as value
             FROM payments
             WHERE tenant_id = $1 AND ops_approval_status IN ('pending_verification', 'pending')`,
            [tenantId]
          ),
          client.query(
            `SELECT COALESCE(SUM(CASE WHEN ops_approval_status = 'approved' THEN final_amount ELSE 0 END), 0)::numeric as "verifiedRevenue"
             FROM payments
             WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3`,
            [tenantId, startOfPeriod, endOfPeriod]
          ),
          client.query(
            `SELECT COALESCE(SUM(CASE WHEN ops_approval_status = 'approved' THEN final_amount ELSE 0 END), 0)::numeric as "allTimeVerified",
                    COALESCE(SUM(CASE WHEN ops_approval_status IN ('pending_verification', 'pending') THEN final_amount ELSE 0 END), 0)::numeric as "allTimePending"
             FROM payments
             WHERE tenant_id = $1`,
            [tenantId]
          ),
        ]);

        const opsMetrics = {
          totalCalls: 0,
          uniqueDials: 0,
          connectedCalls: 0,
          connectRate: 0,
          interestedCalls: 0,
          interestedRate: 0,
          talkTimeMins: 0,
          talkTimeFormatted: "0m 0s",
          totalDurationSeconds: 0,
          dispositionMap: {},
          queueRemainingCount: 0,
          unassignedLeadsCount: 0,
          todayCallbacksCount: 0,
          todayDemosCount: 0,
          todayDemosDoneCount: 0,
          overdueTasksCount: 0,
          todayAgenda: [],
          activeDealsCount: 0,
          activePipelineValue: 0,
          wonDealsCount: 0,
          wonRevenueInPeriod: 0,
          verifiedRevenue: Number(periodPayRes.rows[0]?.verifiedRevenue || 0),
          winRate: 0,
          allTimeWonDealsCount: 0,
          allTimeWonRevenue: 0,
          allTimeLostDealsCount: 0,
          allTimeVerifiedRevenue: Number(allPayRes.rows[0]?.allTimeVerified || 0),
          allTimePendingRevenue: Number(allPayRes.rows[0]?.allTimePending || 0),
          recentWonDeals: [],
          allDealsByStage: [],
          recentDeals: [],
          totalLeadsCount: 0,
          leadsByStatus: [],
          leadsByVertical: [],
          leadsBySource: [],
          leaderboard: [],
          recentCalls: [],
          pendingPaymentsCount: pendingRes.rows[0]?.count || 0,
          pendingPaymentsValue: Number(pendingRes.rows[0]?.value || 0),
        };

        return NextResponse.json({
          role,
          period,
          dateFrom: startOfPeriod.toISOString(),
          dateTo: endOfPeriod.toISOString(),
          targetUserId: null,
          teamMembers: [],
          metrics: opsMetrics,
          stats: opsMetrics,
        });
      }

      // 1. Fetch team members (for dropdown)
      const teamRes = await client.query(
        `SELECT id, full_name as "fullName", email, role, phone_number as "phoneNumber"
         FROM users
         WHERE tenant_id = $1 AND is_active = true AND role IN ('sales_rep', 'sales_manager')
         ORDER BY full_name ASC`,
        [tenantId]
      );
      const teamUsers = teamRes.rows;

      // 2. Fetch call stats in period (exclude non-call sheet_import rows)
      const callWhereClause = targetUserId
        ? "tenant_id = $1 AND call_timestamp >= $2 AND call_timestamp <= $3 AND rep_id = $4 AND COALESCE(log_source, 'dialer_web') <> 'sheet_import'"
        : "tenant_id = $1 AND call_timestamp >= $2 AND call_timestamp <= $3 AND COALESCE(log_source, 'dialer_web') <> 'sheet_import'";
      const callParams = targetUserId
        ? [tenantId, startOfPeriod, endOfPeriod, targetUserId]
        : [tenantId, startOfPeriod, endOfPeriod];

      const callAggRes = await client.query(
        `SELECT disposition, COUNT(id)::int as count, COALESCE(SUM(duration_seconds), 0)::int as duration
         FROM call_logs
         WHERE ${callWhereClause}
         GROUP BY disposition`,
        callParams
      );

      const callCountsRes = await client.query(
        `SELECT COUNT(id)::int as "totalCalls",
                COUNT(DISTINCT lead_id)::int as "uniqueDials",
                COUNT(CASE 
                  WHEN disposition NOT IN ('RNR', 'Ringing No Response', 'Ring No Response', 'Invalid')
                   AND (duration_seconds > 0 OR disposition IN ('Connected', 'Interested', 'Contacted', 'Answered', 'Callback', 'Callback Requested', 'Demo Scheduled', 'Demo Done', 'Demo Completed', 'Already Using Our Service', 'Already Purchased or Using Other Company Service', 'Not Interested', 'Future Requirement'))
                  THEN 1 
                END)::int as "connectedCalls",
                COUNT(CASE 
                  WHEN ${interestedCallSql()}
                  THEN 1 
                END)::int as "interestedCalls",
                COALESCE(SUM(duration_seconds), 0)::int as "totalDuration"
         FROM call_logs
         WHERE ${callWhereClause}`,
        callParams
      );

      const totalCalls = callCountsRes.rows[0]?.totalCalls || 0;
      const uniqueDials = callCountsRes.rows[0]?.uniqueDials || 0;
      const totalDurationSeconds = callCountsRes.rows[0]?.totalDuration || 0;
      let connectedCalls = callCountsRes.rows[0]?.connectedCalls || 0;
      const interestedCalls = callCountsRes.rows[0]?.interestedCalls || 0;
      const interestedRate = connectedCalls > 0 ? Math.round((interestedCalls / connectedCalls) * 100) : 0;

      const dispositionMap: Record<string, number> = {
        Connected: 0,
        RNR: 0,
        Callback: 0,
        "Not Interested": 0,
        "Already Using Our Service": 0,
        "Already Using": 0,
        "Already Purchased or Using Other Company Service": 0,
        "Future Requirement": 0,
        Invalid: 0,
        "Demo Scheduled": 0,
      };

      callAggRes.rows.forEach((c: { disposition: string; count: number; duration: number }) => {
        dispositionMap[c.disposition] = c.count;
      });
      dispositionMap.Connected = connectedCalls;
      dispositionMap["Demo Done"] = (dispositionMap["Demo Done"] || 0) + (dispositionMap["Demo Completed"] || 0);
      dispositionMap["Interested"] = interestedCalls;

      const connectRate = totalCalls > 0 ? Math.round((connectedCalls / totalCalls) * 100) : 0;
      const talkTimeMins = Math.round(totalDurationSeconds / 60);
      const talkTimeFormatted = formatDuration(totalDurationSeconds);

      // 3. Scheduled Tasks (Agenda, Callbacks, Demos)
      const taskWhereClause = targetUserId
        ? "t.tenant_id = $1 AND (t.rep_id = $2 OR l.assigned_rep_id = $2)"
        : "t.tenant_id = $1";
      const taskParams = targetUserId ? [tenantId, targetUserId] : [tenantId];

      const agendaRes = await client.query(
        `SELECT t.id, t.tenant_id as "tenantId", t.lead_id as "leadId", t.rep_id as "repId",
                t.task_type as "taskType", t.scheduled_time as "scheduledTime", t.status,
                t.meeting_link as "meetingLink", t.notes,
                l.id as "leadId", l.phone_number as "phoneNumber", l.contact_name as "contactName",
                l.company_name as "companyName", l.business_vertical as "businessVertical",
                u.full_name as "repFullName"
         FROM scheduled_tasks t
         LEFT JOIN leads l ON t.lead_id = l.id
         LEFT JOIN users u ON t.rep_id = u.id
         WHERE ${taskWhereClause}
           AND (
             -- Pending tasks scheduled for today / this period
             (t.status = 'pending' AND t.scheduled_time >= $${taskParams.length + 1} AND t.scheduled_time <= $${taskParams.length + 2})
             -- Pending overdue tasks
             OR (t.status = 'pending' AND t.scheduled_time < $${taskParams.length + 1})
             -- Pending unconfirmed tasks (client callback yet to confirm)
             OR (t.status = 'pending' AND t.scheduled_time IS NULL)
             -- Demos completed in this period
             OR (t.task_type = 'product_demo' AND t.status = 'completed' AND t.updated_at >= $${taskParams.length + 1} AND t.updated_at <= $${taskParams.length + 2})
           )
         ORDER BY
           CASE
             WHEN t.status = 'completed' THEN 3
             WHEN t.scheduled_time < $${taskParams.length + 1} THEN 0
             WHEN t.scheduled_time IS NOT NULL THEN 1
             ELSE 2
           END,
           t.scheduled_time ASC NULLS LAST
         LIMIT 10`,
        [...taskParams, startOfPeriod, endOfPeriod]
      );

      const todayAgenda = agendaRes.rows.map((r) => ({
        id: r.id,
        tenantId: r.tenantId,
        leadId: r.leadId,
        repId: r.repId,
        taskType: r.taskType,
        scheduledTime: r.scheduledTime,
        status: r.status,
        meetingLink: r.meetingLink,
        notes: r.notes,
        lead: {
          id: r.leadId,
          phoneNumber: r.phoneNumber,
          contactName: r.contactName,
          companyName: r.companyName,
          businessVertical: r.businessVertical,
        },
        rep: { fullName: r.repFullName },
      }));

      const taskStatsRes = await client.query(
        `SELECT
           COUNT(CASE WHEN t.status = 'pending' AND t.scheduled_time < $2 THEN 1 END)::int as "overdueTasksCount",
           COUNT(CASE WHEN t.task_type = 'callback' AND t.status = 'pending' AND ((t.scheduled_time >= $3 AND t.scheduled_time <= $4) OR t.scheduled_time IS NULL) THEN 1 END)::int as "todayCallbacksCount",
           COUNT(CASE WHEN t.task_type = 'product_demo' AND t.status = 'pending' AND t.scheduled_time >= $3 AND t.scheduled_time <= $4 THEN 1 END)::int as "todayDemosCount",
           COUNT(CASE WHEN t.task_type = 'product_demo' AND t.status = 'completed' AND t.updated_at >= $3 AND t.updated_at <= $4 THEN 1 END)::int as "todayDemosDoneCount"
         FROM scheduled_tasks t
         LEFT JOIN leads l ON t.lead_id = l.id
         WHERE ${targetUserId ? "t.tenant_id = $1 AND (t.rep_id = $5 OR l.assigned_rep_id = $5)" : "t.tenant_id = $1"}`,
        targetUserId
          ? [tenantId, now, startOfPeriod, endOfPeriod, targetUserId]
          : [tenantId, now, startOfPeriod, endOfPeriod]
      );

      const overdueTasksCount = taskStatsRes.rows[0]?.overdueTasksCount || 0;
      const todayCallbacksCount = taskStatsRes.rows[0]?.todayCallbacksCount || 0;
      const todayDemosCount = taskStatsRes.rows[0]?.todayDemosCount || 0;
      const todayDemosDoneCount = taskStatsRes.rows[0]?.todayDemosDoneCount || 0;

      // 4. Deals & Pipeline
      const dealWhereClause = targetUserId ? "d.tenant_id = $1 AND d.rep_id = $2" : "d.tenant_id = $1";
      const dealParams = targetUserId ? [tenantId, targetUserId] : [tenantId];

      const dealTotalSql = dealTotalInclGstSql("d");
      const activeDealsRes = await client.query(
        `SELECT d.id, ${dealTotalSql} as "quotedPrice", d.stage, d.service_type as "serviceType",
                d.expected_closing_date as "expectedClosingDate",
                l.company_name as "companyName", l.contact_name as "contactName",
                u.full_name as "repFullName"
         FROM deals d
         JOIN leads l ON d.lead_id = l.id
         JOIN users u ON d.rep_id = u.id
         WHERE ${dealWhereClause} AND d.stage NOT IN ('closed_won', 'closed_lost')
         ORDER BY d.created_at DESC`,
        dealParams
      );

      const activeDeals = activeDealsRes.rows.map((d) => ({
        id: d.id,
        quotedPrice: d.quotedPrice,
        stage: d.stage,
        serviceType: d.serviceType,
        expectedClosingDate: d.expectedClosingDate,
        lead: { companyName: d.companyName, contactName: d.contactName },
        rep: { fullName: d.repFullName },
      }));

      const activeDealsCount = activeDeals.length;
      const activePipelineValue = activeDeals.reduce((sum, d) => sum + Number(d.quotedPrice || 0), 0);

      await ensureDealSplitsTable(client);

      const closeDateSql = dealCloseDateSql("d");
      const dealPeriodRes = targetUserId
        ? await client.query(
            `WITH ${effectiveDealSharesCte()}
             SELECT
               COUNT(DISTINCT CASE WHEN d.stage = 'closed_won' THEN d.id END)::int as "wonDealsCount",
               COALESCE(SUM(CASE WHEN d.stage = 'closed_won' THEN ${dealTotalSql} * eds.share_ratio ELSE 0 END), 0)::numeric as "wonRevenueInPeriod",
               COUNT(DISTINCT CASE WHEN d.stage = 'closed_lost' THEN d.id END)::int as "lostDealsCount"
             FROM deals d
             JOIN effective_deal_shares eds ON eds.deal_id = d.id AND eds.rep_id = $2
             WHERE d.tenant_id = $1
               AND (CASE WHEN d.stage = 'closed_won' THEN ${closeDateSql} ELSE d.updated_at END) >= $3
               AND (CASE WHEN d.stage = 'closed_won' THEN ${closeDateSql} ELSE d.updated_at END) <= $4`,
            [tenantId, targetUserId, startOfPeriod, endOfPeriod]
          )
        : await client.query(
            `SELECT
               COUNT(CASE WHEN d.stage = 'closed_won' THEN 1 END)::int as "wonDealsCount",
               COALESCE(SUM(CASE WHEN d.stage = 'closed_won' THEN ${dealTotalSql} ELSE 0 END), 0)::numeric as "wonRevenueInPeriod",
               COUNT(CASE WHEN d.stage = 'closed_lost' THEN 1 END)::int as "lostDealsCount"
             FROM deals d
             WHERE d.tenant_id = $1
               AND (CASE WHEN d.stage = 'closed_won' THEN ${closeDateSql} ELSE d.updated_at END) >= $2
               AND (CASE WHEN d.stage = 'closed_won' THEN ${closeDateSql} ELSE d.updated_at END) <= $3`,
            [tenantId, startOfPeriod, endOfPeriod]
          );

      const wonDealsCount = dealPeriodRes.rows[0]?.wonDealsCount || 0;
      const wonRevenueInPeriod = Number(dealPeriodRes.rows[0]?.wonRevenueInPeriod || 0);
      const lostDealsInPeriod = dealPeriodRes.rows[0]?.lostDealsCount || 0;

      // Lifetime/All-Time Deal Metrics (cumulative regardless of current period; weighted for approved splits per rep)
      const allTimeDealsRes = targetUserId
        ? await client.query(
            `WITH ${effectiveDealSharesCte()}
             SELECT
               COUNT(DISTINCT CASE WHEN d.stage = 'closed_won' THEN d.id END)::int as "allTimeWonDealsCount",
               COALESCE(SUM(CASE WHEN d.stage = 'closed_won' THEN ${dealTotalSql} * eds.share_ratio ELSE 0 END), 0)::numeric as "allTimeWonRevenue",
               COUNT(DISTINCT CASE WHEN d.stage = 'closed_lost' THEN d.id END)::int as "allTimeLostDealsCount"
             FROM deals d
             JOIN effective_deal_shares eds ON eds.deal_id = d.id AND eds.rep_id = $2
             WHERE d.tenant_id = $1`,
            [tenantId, targetUserId]
          )
        : await client.query(
            `SELECT
               COUNT(CASE WHEN d.stage = 'closed_won' THEN 1 END)::int as "allTimeWonDealsCount",
               COALESCE(SUM(CASE WHEN d.stage = 'closed_won' THEN ${dealTotalSql} ELSE 0 END), 0)::numeric as "allTimeWonRevenue",
               COUNT(CASE WHEN d.stage = 'closed_lost' THEN 1 END)::int as "allTimeLostDealsCount"
             FROM deals d
             WHERE d.tenant_id = $1`,
            [tenantId]
          );

      const allTimeWonDealsCount = allTimeDealsRes.rows[0]?.allTimeWonDealsCount || 0;
      const allTimeWonRevenue = Number(allTimeDealsRes.rows[0]?.allTimeWonRevenue || 0);
      const allTimeLostDealsCount = allTimeDealsRes.rows[0]?.allTimeLostDealsCount || 0;

      const totalClosed = wonDealsCount + lostDealsInPeriod;
      const winRate = totalClosed > 0
        ? Math.round((wonDealsCount / totalClosed) * 100)
        : (allTimeWonDealsCount + allTimeLostDealsCount > 0
          ? Math.round((allTimeWonDealsCount / (allTimeWonDealsCount + allTimeLostDealsCount)) * 100)
          : 0);

      // Recent Closed Won Deals (including approved split attribution)
      const wonDealsRes = targetUserId
        ? await client.query(
            `WITH ${effectiveDealSharesCte()}
             SELECT d.id, (${dealTotalSql} * eds.share_ratio) as "quotedPrice", d.stage, d.service_type as "serviceType",
                    ${closeDateSql} as "closedAt", d.created_at as "createdAt",
                    eds.percentage as "splitPercentage", eds.is_split as "isSplit",
                    l.id as "leadId", l.company_name as "companyName", l.contact_name as "contactName",
                    l.phone_number as "phoneNumber",
                    u.full_name as "repFullName", u.id as "repId",
                    p.id as "paymentId", p.ops_approval_status as "opsApprovalStatus",
                    (p.final_amount * eds.share_ratio) as "paymentAmount"
             FROM deals d
             JOIN effective_deal_shares eds ON eds.deal_id = d.id AND eds.rep_id = $2
             JOIN leads l ON d.lead_id = l.id
             JOIN users u ON d.rep_id = u.id
             LEFT JOIN LATERAL (
               SELECT id, ops_approval_status, final_amount
               FROM payments
               WHERE deal_id = d.id
               ORDER BY created_at DESC
               LIMIT 1
             ) p ON true
             WHERE d.tenant_id = $1 AND d.stage = 'closed_won'
             ORDER BY ${closeDateSql} DESC
             LIMIT 10`,
            [tenantId, targetUserId]
          )
        : await client.query(
            `SELECT d.id, ${dealTotalSql} as "quotedPrice", d.stage, d.service_type as "serviceType",
                    ${closeDateSql} as "closedAt", d.created_at as "createdAt",
                    100.0 as "splitPercentage", false as "isSplit",
                    l.id as "leadId", l.company_name as "companyName", l.contact_name as "contactName",
                    l.phone_number as "phoneNumber",
                    u.full_name as "repFullName", u.id as "repId",
                    p.id as "paymentId", p.ops_approval_status as "opsApprovalStatus", p.final_amount as "paymentAmount"
             FROM deals d
             JOIN leads l ON d.lead_id = l.id
             JOIN users u ON d.rep_id = u.id
             LEFT JOIN LATERAL (
               SELECT id, ops_approval_status, final_amount
               FROM payments
               WHERE deal_id = d.id
               ORDER BY created_at DESC
               LIMIT 1
             ) p ON true
             WHERE d.tenant_id = $1 AND d.stage = 'closed_won'
             ORDER BY ${closeDateSql} DESC
             LIMIT 10`,
            [tenantId]
          );

      const recentWonDeals = wonDealsRes.rows.map((r) => ({
        id: r.id,
        quotedPrice: Number(r.quotedPrice || 0),
        stage: r.stage,
        serviceType: r.serviceType,
        closedAt: r.closedAt,
        leadId: r.leadId,
        companyName: r.companyName,
        contactName: r.contactName,
        phoneNumber: r.phoneNumber,
        repFullName: r.repFullName,
        paymentId: r.paymentId,
        opsApprovalStatus: r.opsApprovalStatus,
        paymentAmount: r.paymentAmount ? Number(r.paymentAmount) : null,
        splitPercentage: r.isSplit ? Number(r.splitPercentage || 100) : null,
      }));

      const dealsByStageRes = await client.query(
        `SELECT d.stage, COUNT(d.id)::int as count, COALESCE(SUM(${dealTotalSql}), 0)::numeric as value
         FROM deals d
         WHERE ${dealWhereClause}
         GROUP BY d.stage`,
        dealParams
      );

      // 5. Verified & Pending Payments Revenue (respecting approved rep percentage splits)
      const effectivePaymentDate = `COALESCE(CASE WHEN pd.stage = 'closed_won' THEN ${dealCloseDateSql("pd")} ELSE NULL END, p.created_at)`;
      const paymentsAggRes = targetUserId
        ? await client.query(
            `WITH ${effectiveDealSharesCte()}
             SELECT COALESCE(SUM(p.final_amount * COALESCE(eds.share_ratio, CASE WHEN p.rep_id = $2 THEN 1.0 ELSE 0.0 END)), 0)::numeric as "verifiedRevenue"
             FROM payments p
             LEFT JOIN deals pd ON p.deal_id = pd.id
             LEFT JOIN effective_deal_shares eds ON eds.deal_id = p.deal_id AND eds.rep_id = $2
             WHERE p.tenant_id = $1
               AND (eds.rep_id = $2 OR (p.rep_id = $2 AND p.deal_id IS NULL))
               AND p.ops_approval_status = 'approved'
               AND ${effectivePaymentDate} >= $3
               AND ${effectivePaymentDate} <= $4`,
            [tenantId, targetUserId, startOfPeriod, endOfPeriod]
          )
        : await client.query(
            `SELECT COALESCE(SUM(p.final_amount), 0)::numeric as "verifiedRevenue"
             FROM payments p
             LEFT JOIN deals pd ON p.deal_id = pd.id
             WHERE p.tenant_id = $1
               AND p.ops_approval_status = 'approved'
               AND ${effectivePaymentDate} >= $2
               AND ${effectivePaymentDate} <= $3`,
            [tenantId, startOfPeriod, endOfPeriod]
          );
      const verifiedRevenue = Number(paymentsAggRes.rows[0]?.verifiedRevenue || 0);

      // Cumulative Payments Revenue (Approved vs Pending Verification)
      const allTimePaymentsRes = targetUserId
        ? await client.query(
            `WITH ${effectiveDealSharesCte()}
             SELECT
               COALESCE(SUM(CASE WHEN p.ops_approval_status = 'approved' THEN p.final_amount * COALESCE(eds.share_ratio, CASE WHEN p.rep_id = $2 THEN 1.0 ELSE 0.0 END) ELSE 0 END), 0)::numeric as "allTimeVerifiedRevenue",
               COALESCE(SUM(CASE WHEN p.ops_approval_status = 'pending_verification' THEN p.final_amount * COALESCE(eds.share_ratio, CASE WHEN p.rep_id = $2 THEN 1.0 ELSE 0.0 END) ELSE 0 END), 0)::numeric as "allTimePendingRevenue"
             FROM payments p
             LEFT JOIN effective_deal_shares eds ON eds.deal_id = p.deal_id AND eds.rep_id = $2
             WHERE p.tenant_id = $1 AND (eds.rep_id = $2 OR (p.rep_id = $2 AND p.deal_id IS NULL))`,
            [tenantId, targetUserId]
          )
        : await client.query(
            `SELECT
               COALESCE(SUM(CASE WHEN ops_approval_status = 'approved' THEN final_amount ELSE 0 END), 0)::numeric as "allTimeVerifiedRevenue",
               COALESCE(SUM(CASE WHEN ops_approval_status = 'pending_verification' THEN final_amount ELSE 0 END), 0)::numeric as "allTimePendingRevenue"
             FROM payments
             WHERE tenant_id = $1`,
            [tenantId]
          );
      const allTimeVerifiedRevenue = Number(allTimePaymentsRes.rows[0]?.allTimeVerifiedRevenue || 0);
      const allTimePendingRevenue = Number(allTimePaymentsRes.rows[0]?.allTimePendingRevenue || 0);

      // 6. Lead Distribution & Queue stats
      let queueRemainingCount = 0;
      let totalLeadsCount = 0;
      let unassignedLeadsCount = 0;

      if (targetUserId) {
        const leadCountsRes = await client.query(
          `SELECT
             COUNT(id)::int as "totalLeadsCount",
             COUNT(CASE WHEN assigned_rep_id IS NULL THEN 1 END)::int as "unassignedLeadsCount",
             COUNT(CASE WHEN assigned_rep_id = $2 AND (status = 'new' OR (status = 'rnr' AND rnr_count < 3)) THEN 1 END)::int as "queueRemainingCount"
           FROM leads
           WHERE tenant_id = $1`,
          [tenantId, targetUserId]
        );
        totalLeadsCount = leadCountsRes.rows[0]?.totalLeadsCount || 0;
        unassignedLeadsCount = leadCountsRes.rows[0]?.unassignedLeadsCount || 0;
        queueRemainingCount = leadCountsRes.rows[0]?.queueRemainingCount || 0;
      } else {
        const leadCountsRes = await client.query(
          `SELECT
             COUNT(id)::int as "totalLeadsCount",
             COUNT(CASE WHEN assigned_rep_id IS NULL THEN 1 END)::int as "unassignedLeadsCount",
             COUNT(CASE WHEN (status = 'new' OR (status = 'rnr' AND rnr_count < 3)) THEN 1 END)::int as "queueRemainingCount"
           FROM leads
           WHERE tenant_id = $1`,
          [tenantId]
        );
        totalLeadsCount = leadCountsRes.rows[0]?.totalLeadsCount || 0;
        unassignedLeadsCount = leadCountsRes.rows[0]?.unassignedLeadsCount || 0;
        queueRemainingCount = leadCountsRes.rows[0]?.queueRemainingCount || 0;
      }

      const [leadsStatusRes, leadsVerticalRes, leadsSourceRes] = await Promise.all([
        client.query(
          `SELECT status, COUNT(id)::int as count
           FROM leads
           WHERE tenant_id = $1 ${targetUserId ? "AND assigned_rep_id = $2" : ""}
           GROUP BY status`,
          targetUserId ? [tenantId, targetUserId] : [tenantId]
        ),
        client.query(
          `SELECT business_vertical as vertical, COUNT(id)::int as count
           FROM leads
           WHERE tenant_id = $1 AND business_vertical IS NOT NULL
           GROUP BY business_vertical
           ORDER BY count DESC
           LIMIT 6`,
          [tenantId]
        ),
        client.query(
          `SELECT source, COUNT(id)::int as count
           FROM leads
           WHERE tenant_id = $1
           GROUP BY source
           ORDER BY count DESC
           LIMIT 5`,
          [tenantId]
        ),
      ]);

      // 7. Recent Activities Timeline
      const recentCallsRes = await client.query(
        `SELECT c.id, c.tenant_id as "tenantId", c.lead_id as "leadId", c.rep_id as "repId",
                c.disposition, c.duration_seconds as "durationSeconds", c.remark,
                c.call_timestamp as "callTimestamp",
                l.id as "leadId", l.phone_number as "phoneNumber", l.contact_name as "contactName",
                l.company_name as "companyName", l.business_vertical as "businessVertical",
                u.full_name as "repFullName"
         FROM call_logs c
         JOIN leads l ON c.lead_id = l.id
         JOIN users u ON c.rep_id = u.id
         WHERE ${targetUserId ? "c.tenant_id = $1 AND c.call_timestamp >= $2 AND c.call_timestamp <= $3 AND c.rep_id = $4" : "c.tenant_id = $1 AND c.call_timestamp >= $2 AND c.call_timestamp <= $3"}
           AND COALESCE(c.log_source, 'dialer_web') <> 'sheet_import'
         ORDER BY c.call_timestamp DESC
         LIMIT 8`,
        callParams
      );

      const recentCalls = recentCallsRes.rows.map((c) => ({
        id: c.id,
        tenantId: c.tenantId,
        leadId: c.leadId,
        repId: c.repId,
        disposition: c.disposition,
        durationSeconds: c.durationSeconds,
        remark: c.remark,
        callTimestamp: c.callTimestamp,
        lead: {
          id: c.leadId,
          phoneNumber: c.phoneNumber,
          contactName: c.contactName,
          companyName: c.companyName,
          businessVertical: c.businessVertical,
        },
        rep: { fullName: c.repFullName },
      }));

      // 8. Team Leaderboard (for Level 2 & Level 3 in All-Team View)
      let leaderboard: Array<{
        repId: string;
        repName: string;
        repRole: string;
        totalCalls: number;
        connectedCalls: number;
        connectRate: number;
        talkTimeMins: number;
        talkTimeFormatted?: string;
        demosBooked: number;
        demosDone: number;
        wonDeals: number;
        wonRevenue: number;
        allTimeWonDeals: number;
        allTimeWonRevenue: number;
      }> = [];

      if (isManagerOrAdmin(role) && !targetUserId) {
        const boardRes = await client.query(
          `WITH ${effectiveDealSharesCte()}
           SELECT u.id as "repId", u.full_name as "repName", u.role as "repRole",
                  COALESCE(cl.total_calls, 0)::int as "totalCalls",
                  COALESCE(cl.connected_calls, 0)::int as "connectedCalls",
                  COALESCE(cl.interested_calls, 0)::int as "interestedCalls",
                  COALESCE(cl.talk_time, 0)::int as "talkTimeMins",
                  COALESCE(cl.talk_time_secs, 0)::int as "talkTimeSecs",
                  COALESCE(st.demos_booked, 0)::int as "demosBooked",
                  COALESCE(dd_agg.demos_done, 0)::int as "demosDone",
                  COALESCE(dl.won_deals, 0)::int as "wonDeals",
                  COALESCE(dl.won_revenue, 0)::numeric as "wonRevenue",
                  COALESCE(dl_all.all_won_deals, 0)::int as "allTimeWonDeals",
                  COALESCE(dl_all.all_won_revenue, 0)::numeric as "allTimeWonRevenue"
           FROM users u
           LEFT JOIN (
             SELECT rep_id,
                    COUNT(id) as total_calls,
                    COUNT(CASE WHEN duration_seconds > 0 OR disposition ILIKE '%Connected%' OR disposition = 'Contacted' OR disposition = 'Interested' THEN 1 END) as connected_calls,
                    COUNT(CASE 
                      WHEN ${interestedCallSql()}
                      THEN 1 
                    END) as interested_calls,
                    ROUND(SUM(duration_seconds) / 60) as talk_time,
                    COALESCE(SUM(duration_seconds), 0) as talk_time_secs
             FROM call_logs
             WHERE tenant_id = $1 AND call_timestamp >= $2 AND call_timestamp <= $3
               AND COALESCE(log_source, 'dialer_web') <> 'sheet_import'
             GROUP BY rep_id
           ) cl ON u.id = cl.rep_id
           LEFT JOIN (
             SELECT rep_id, COUNT(DISTINCT lead_id) as demos_booked
             FROM (
               SELECT rep_id, lead_id FROM scheduled_tasks
               WHERE tenant_id = $1 AND task_type = 'product_demo' AND status = 'pending'
                 AND ((scheduled_time >= $2 AND scheduled_time <= $3) OR (created_at >= $2 AND created_at <= $3))
               UNION
               SELECT rep_id, lead_id FROM call_logs
               WHERE tenant_id = $1 AND disposition = 'Demo Scheduled'
                 AND call_timestamp >= $2 AND call_timestamp <= $3
             ) db_agg
             GROUP BY rep_id
           ) st ON u.id = st.rep_id
           LEFT JOIN (
             SELECT rep_id, COUNT(DISTINCT entity_key) as demos_done
             FROM (
               SELECT rep_id, lead_id::text as entity_key FROM scheduled_tasks
               WHERE tenant_id = $1 AND task_type = 'product_demo' AND status = 'completed' AND updated_at >= $2 AND updated_at <= $3
               UNION
               SELECT rep_id, lead_id::text as entity_key FROM call_logs
               WHERE tenant_id = $1 AND (disposition = 'Demo Done' OR disposition = 'Demo Completed') AND call_timestamp >= $2 AND call_timestamp <= $3
               UNION
               SELECT eds.rep_id, COALESCE(d.lead_id::text, d.id::text) as entity_key
               FROM deals d
               JOIN effective_deal_shares eds ON eds.deal_id = d.id
               WHERE d.tenant_id = $1 AND d.stage = 'demo_done'
                 AND COALESCE(d.updated_at, d.created_at) >= $2
                 AND COALESCE(d.updated_at, d.created_at) <= $3
             ) dd
             GROUP BY rep_id
           ) dd_agg ON u.id = dd_agg.rep_id
           LEFT JOIN (
             SELECT eds.rep_id, COUNT(DISTINCT eds.deal_id) as won_deals, SUM(${dealTotalSql} * eds.share_ratio) as won_revenue
             FROM deals d
             JOIN effective_deal_shares eds ON eds.deal_id = d.id
             WHERE d.tenant_id = $1 AND d.stage = 'closed_won'
               AND ${dealCloseDateSql("d")} >= $2 AND ${dealCloseDateSql("d")} <= $3
             GROUP BY eds.rep_id
           ) dl ON u.id = dl.rep_id
           LEFT JOIN (
             SELECT eds.rep_id, COUNT(DISTINCT eds.deal_id) as all_won_deals, SUM(${dealTotalSql} * eds.share_ratio) as all_won_revenue
             FROM deals d
             JOIN effective_deal_shares eds ON eds.deal_id = d.id
             WHERE d.tenant_id = $1 AND d.stage = 'closed_won'
             GROUP BY eds.rep_id
           ) dl_all ON u.id = dl_all.rep_id
           WHERE u.tenant_id = $1 AND u.is_active = true AND u.role IN ('sales_rep', 'sales_manager')
           ORDER BY "wonRevenue" DESC, "allTimeWonRevenue" DESC, "totalCalls" DESC`,
          [tenantId, startOfPeriod, endOfPeriod]
        );

        leaderboard = boardRes.rows.map((r) => {
          const calls = r.totalCalls || 0;
          const connected = r.connectedCalls || 0;
          const interested = r.interestedCalls || 0;
          return {
            repId: r.repId,
            repName: r.repName,
            repRole: r.repRole,
            totalCalls: calls,
            connectedCalls: connected,
            connectRate: calls > 0 ? Math.round((connected / calls) * 100) : 0,
            interestedCalls: interested,
            interestedRate: connected > 0 ? Math.round((interested / connected) * 100) : 0,
            talkTimeMins: r.talkTimeMins || 0,
            talkTimeFormatted: formatDuration(r.talkTimeSecs || 0),
            demosBooked: r.demosBooked || 0,
            demosDone: r.demosDone || 0,
            wonDeals: r.wonDeals || 0,
            wonRevenue: Number(r.wonRevenue || 0),
            allTimeWonDeals: r.allTimeWonDeals || 0,
            allTimeWonRevenue: Number(r.allTimeWonRevenue || 0),
          };
        });
      }

      // 9. Accounts Ops Specific Pending Queue
      const pendingRes = await client.query(
        `SELECT COUNT(id)::int as count, COALESCE(SUM(final_amount), 0)::numeric as value
         FROM payments
         WHERE tenant_id = $1 AND ops_approval_status = 'pending_verification'`,
        [tenantId]
      );

      const pendingPaymentsCount = pendingRes.rows[0]?.count || 0;
      const pendingPaymentsValue = Number(pendingRes.rows[0]?.value || 0);

      const metrics = {
        // Telephony
        totalCalls,
        uniqueDials,
        connectedCalls,
        connectRate,
        interestedCalls,
        interestedRate,
        talkTimeMins,
        talkTimeFormatted,
        totalDurationSeconds,
        dispositionMap,
        // Queue & Agenda
        queueRemainingCount,
        unassignedLeadsCount,
        todayCallbacksCount,
        todayDemosCount,
        todayDemosDoneCount,
        overdueTasksCount,
        todayAgenda,
        // Pipeline & Revenue
        activeDealsCount,
        activePipelineValue,
        wonDealsCount,
        wonRevenueInPeriod,
        verifiedRevenue,
        winRate,
        allTimeWonDealsCount,
        allTimeWonRevenue,
        allTimeLostDealsCount,
        allTimeVerifiedRevenue,
        allTimePendingRevenue,
        recentWonDeals,
        allDealsByStage: dealsByStageRes.rows.map((s) => ({
          stage: s.stage,
          count: s.count,
          value: Number(s.value || 0),
        })),
        recentDeals: activeDeals.slice(0, 5),
        // Leads & Verticals
        totalLeadsCount,
        leadsByStatus: leadsStatusRes.rows.map((s) => ({
          status: s.status,
          count: s.count,
        })),
        leadsByVertical: leadsVerticalRes.rows.map((v) => ({
          vertical: v.vertical || "Unspecified",
          count: v.count,
        })),
        leadsBySource: leadsSourceRes.rows.map((s) => ({
          source: s.source,
          count: s.count,
        })),
        // Team Leaderboard
        leaderboard,
        // Recent Activities
        recentCalls,
        // Accounts Ops
        pendingPaymentsCount,
        pendingPaymentsValue,
      };

      return NextResponse.json({
        role,
        period,
        dateFrom: startOfPeriod.toISOString(),
        dateTo: endOfPeriod.toISOString(),
        targetUserId: targetUserId || null,
        teamMembers: teamUsers,
        metrics,
        stats: metrics,
      });
    });
  } catch (error: any) {
    console.error("[DASHBOARD_STATS_ERROR]", error);
    return NextResponse.json(
      { error: "Failed to generate dashboard statistics" },
      { status: 500 }
    );
  }
}
