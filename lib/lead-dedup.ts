import { PoolClient } from "pg";

export interface DuplicateGroupSummary {
  normalizedPhone: string;
  count: number;
  winnerId: string;
  winnerTitle: string;
  loserIds: string[];
}

export interface DeduplicationResult {
  mergedGroups: number;
  removedLeads: number;
  movedCallLogs: number;
  movedTasks: number;
  movedDeals: number;
  movedPayments: number;
  movedHistory: number;
  uniqueIndexReady: boolean;
  details: DuplicateGroupSummary[];
}

interface LeadCandidateRow {
  id: string;
  phone_number: string;
  contact_name: string | null;
  company_name: string | null;
  website_url: string | null;
  business_vertical: string | null;
  service_type: string | null;
  assigned_rep_id: string | null;
  first_assigned_rep_id: string | null;
  first_assigned_at: Date | null;
  status: string;
  is_interested: boolean;
  custom_metadata: Record<string, any> | null;
  created_at: Date;
  updated_at: Date;
  deals_count: number;
}

const STATUS_PRIORITY: Record<string, number> = {
  won: 100,
  deal_created: 90,
  demo_done: 80,
  demo_scheduled: 70,
  interested: 60,
  callback: 50,
  future_requirement: 45,
  rnr: 40,
  already_using: 35,
  already_purchased: 35,
  not_interested: 25,
  lost: 20,
  invalid: 15,
  uncontacted: 5,
  new: 1,
};

function mergeServiceTypes(values: Array<string | null | undefined>): string | null {
  const seen = new Map<string, string>();
  for (const val of values) {
    if (!val) continue;
    for (const part of val.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) seen.set(key, trimmed);
    }
  }
  return seen.size > 0 ? Array.from(seen.values()).join(", ") : null;
}

export async function findDuplicateLeadGroups(
  client: PoolClient,
  tenantId: string
): Promise<{
  duplicateGroupsCount: number;
  extraRowsCount: number;
  groups: DuplicateGroupSummary[];
}> {
  const res = await client.query(
    `SELECT RIGHT(REGEXP_REPLACE(phone_number, '\\D', '', 'g'), 10) as norm_phone,
            COUNT(*)::int as cnt
     FROM leads
     WHERE tenant_id = $1
       AND LENGTH(REGEXP_REPLACE(phone_number, '\\D', '', 'g')) >= 10
     GROUP BY RIGHT(REGEXP_REPLACE(phone_number, '\\D', '', 'g'), 10)
     HAVING COUNT(*) > 1
     ORDER BY COUNT(*) DESC, norm_phone ASC
     LIMIT 200`,
    [tenantId]
  );

  let extraRowsCount = 0;
  const groups: DuplicateGroupSummary[] = [];

  for (const row of res.rows) {
    const normPhone = row.norm_phone as string;
    extraRowsCount += Math.max(0, (row.cnt as number) - 1);

    const candidates = await client.query<LeadCandidateRow>(
      `SELECT l.id, l.phone_number, l.contact_name, l.company_name, l.status,
              l.updated_at, l.created_at,
              (SELECT COUNT(*)::int FROM deals d WHERE d.lead_id = l.id AND d.tenant_id = l.tenant_id) as deals_count
       FROM leads l
       WHERE l.tenant_id = $1
         AND RIGHT(REGEXP_REPLACE(l.phone_number, '\\D', '', 'g'), 10) = $2
       ORDER BY
         (CASE WHEN COALESCE(NULLIF(TRIM(l.company_name), ''), NULLIF(TRIM(l.contact_name), '')) IS NOT NULL THEN 0 ELSE 1 END) ASC,
         (SELECT COUNT(*) FROM deals d WHERE d.lead_id = l.id AND d.tenant_id = l.tenant_id) DESC,
         (CASE WHEN LOWER(l.status) NOT IN ('new', 'uncontacted') THEN 0 ELSE 1 END) ASC,
         l.updated_at DESC,
         l.created_at DESC`,
      [tenantId, normPhone]
    );

    if (candidates.rows.length > 1) {
      const winner = candidates.rows[0];
      const losers = candidates.rows.slice(1);
      groups.push({
        normalizedPhone: normPhone,
        count: candidates.rows.length,
        winnerId: winner.id,
        winnerTitle:
          winner.company_name?.trim() ||
          winner.contact_name?.trim() ||
          winner.phone_number,
        loserIds: losers.map((l) => l.id),
      });
    }
  }

  return {
    duplicateGroupsCount: groups.length,
    extraRowsCount,
    groups,
  };
}

export async function mergeDuplicateLeadsForTenant(
  client: PoolClient,
  tenantId: string
): Promise<DeduplicationResult> {
  const dupRes = await client.query(
    `SELECT RIGHT(REGEXP_REPLACE(phone_number, '\\D', '', 'g'), 10) as norm_phone
     FROM leads
     WHERE tenant_id = $1
       AND LENGTH(REGEXP_REPLACE(phone_number, '\\D', '', 'g')) >= 10
     GROUP BY RIGHT(REGEXP_REPLACE(phone_number, '\\D', '', 'g'), 10)
     HAVING COUNT(*) > 1`,
    [tenantId]
  );

  let mergedGroups = 0;
  let removedLeads = 0;
  let movedCallLogs = 0;
  let movedTasks = 0;
  let movedDeals = 0;
  let movedPayments = 0;
  let movedHistory = 0;
  const details: DuplicateGroupSummary[] = [];

  for (const grp of dupRes.rows) {
    const normPhone = grp.norm_phone as string;
    const rowsRes = await client.query<LeadCandidateRow>(
      `SELECT l.id, l.phone_number, l.contact_name, l.company_name, l.website_url,
              l.business_vertical, l.service_type, l.assigned_rep_id,
              l.first_assigned_rep_id, l.first_assigned_at, l.status,
              COALESCE(l.is_interested, false) as is_interested,
              l.custom_metadata, l.created_at, l.updated_at,
              (SELECT COUNT(*)::int FROM deals d WHERE d.lead_id = l.id AND d.tenant_id = l.tenant_id) as deals_count
       FROM leads l
       WHERE l.tenant_id = $1
         AND RIGHT(REGEXP_REPLACE(l.phone_number, '\\D', '', 'g'), 10) = $2
       ORDER BY
         (CASE WHEN COALESCE(NULLIF(TRIM(l.company_name), ''), NULLIF(TRIM(l.contact_name), '')) IS NOT NULL THEN 0 ELSE 1 END) ASC,
         (SELECT COUNT(*) FROM deals d WHERE d.lead_id = l.id AND d.tenant_id = l.tenant_id) DESC,
         (CASE WHEN LOWER(l.status) NOT IN ('new', 'uncontacted') THEN 0 ELSE 1 END) ASC,
         l.updated_at DESC,
         l.created_at DESC
       FOR UPDATE OF l`,
      [tenantId, normPhone]
    );

    if (rowsRes.rows.length < 2) continue;

    const winner = rowsRes.rows[0];
    const losers = rowsRes.rows.slice(1);
    const loserIds = losers.map((l) => l.id);

    const pickFirst = (getter: (r: LeadCandidateRow) => string | null | undefined) => {
      for (const r of rowsRes.rows) {
        const val = getter(r)?.trim();
        if (val) return val;
      }
      return null;
    };

    const mergedMeta: Record<string, any> = {};
    for (let i = rowsRes.rows.length - 1; i >= 0; i--) {
      const m = rowsRes.rows[i].custom_metadata;
      if (m && typeof m === "object") {
        Object.assign(mergedMeta, m);
      }
    }

    let bestStatus = winner.status;
    let bestScore = STATUS_PRIORITY[String(winner.status || "").toLowerCase()] ?? 10;
    for (const r of losers) {
      const s = String(r.status || "").toLowerCase();
      const score = STATUS_PRIORITY[s] ?? 10;
      if (score > bestScore) {
        bestScore = score;
        bestStatus = r.status;
      }
    }

    const mergedAssignedRep =
      rowsRes.rows.find((r) => Boolean(r.assigned_rep_id))?.assigned_rep_id || null;
    const mergedFirstAssignedRep =
      rowsRes.rows.find((r) => Boolean(r.first_assigned_rep_id))?.first_assigned_rep_id ||
      mergedAssignedRep;
    const mergedFirstAssignedAt =
      rowsRes.rows.find((r) => Boolean(r.first_assigned_at))?.first_assigned_at || null;
    const mergedInterested = rowsRes.rows.some((r) => Boolean(r.is_interested));

    // Re-parent all child entities to the surviving lead
    const [clRes, stRes, dlRes, payRes, histRes] = await Promise.all([
      client.query(
        `UPDATE call_logs SET lead_id = $1 WHERE tenant_id = $2 AND lead_id = ANY($3::uuid[])`,
        [winner.id, tenantId, loserIds]
      ),
      client.query(
        `UPDATE scheduled_tasks SET lead_id = $1 WHERE tenant_id = $2 AND lead_id = ANY($3::uuid[])`,
        [winner.id, tenantId, loserIds]
      ),
      client.query(
        `UPDATE deals SET lead_id = $1 WHERE tenant_id = $2 AND lead_id = ANY($3::uuid[])`,
        [winner.id, tenantId, loserIds]
      ),
      client.query(
        `UPDATE payments SET lead_id = $1 WHERE tenant_id = $2 AND lead_id = ANY($3::uuid[])`,
        [winner.id, tenantId, loserIds]
      ),
      client.query(
        `UPDATE lead_stage_history SET lead_id = $1 WHERE tenant_id = $2 AND lead_id = ANY($3::uuid[])`,
        [winner.id, tenantId, loserIds]
      ),
    ]);

    await client.query(
      `SAVEPOINT sp_push_to_dial;
       UPDATE push_to_dial_jobs SET lead_id = $1 WHERE tenant_id = $2 AND lead_id = ANY($3::uuid[]);
       RELEASE SAVEPOINT sp_push_to_dial;`,
      [winner.id, tenantId, loserIds]
    ).catch(async () => {
      await client.query(`ROLLBACK TO SAVEPOINT sp_push_to_dial`).catch(() => {});
    });

    movedCallLogs += clRes.rowCount || 0;
    movedTasks += stRes.rowCount || 0;
    movedDeals += dlRes.rowCount || 0;
    movedPayments += payRes.rowCount || 0;
    movedHistory += histRes.rowCount || 0;

    // Enrich survivor lead and recalculate accurate rnr_count
    await client.query(
      `UPDATE leads
       SET phone_number = $1,
           contact_name = $2,
           company_name = $3,
           website_url = $4,
           business_vertical = $5,
           service_type = $6,
           assigned_rep_id = COALESCE(assigned_rep_id, $7),
           first_assigned_rep_id = COALESCE(first_assigned_rep_id, $8),
           first_assigned_at = COALESCE(first_assigned_at, $9),
           status = $10,
           is_interested = $11,
           custom_metadata = $12::jsonb,
           rnr_count = (
             SELECT COUNT(*)::int
             FROM call_logs
             WHERE lead_id = $13 AND tenant_id = $14
               AND disposition IN ('RNR', 'Ringing No Response', 'Ring No Response')
           ),
           updated_at = NOW()
       WHERE id = $13 AND tenant_id = $14`,
      [
        normPhone,
        pickFirst((r) => r.contact_name),
        pickFirst((r) => r.company_name),
        pickFirst((r) => r.website_url),
        pickFirst((r) => r.business_vertical),
        mergeServiceTypes(rowsRes.rows.map((r) => r.service_type)),
        mergedAssignedRep,
        mergedFirstAssignedRep,
        mergedFirstAssignedAt,
        bestStatus,
        mergedInterested,
        JSON.stringify(mergedMeta),
        winner.id,
        tenantId,
      ]
    );

    const delRes = await client.query(
      `DELETE FROM leads WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
      [tenantId, loserIds]
    );

    removedLeads += delRes.rowCount || 0;
    mergedGroups += 1;

    details.push({
      normalizedPhone: normPhone,
      count: rowsRes.rows.length,
      winnerId: winner.id,
      winnerTitle:
        pickFirst((r) => r.company_name) ||
        pickFirst((r) => r.contact_name) ||
        normPhone,
      loserIds,
    });
  }

  let uniqueIndexReady = false;
  await client.query(`SAVEPOINT sp_unique_lead_phone`);
  try {
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_tenant_norm_phone
      ON leads (tenant_id, (RIGHT(REGEXP_REPLACE(phone_number, '\\D', '', 'g'), 10)))
      WHERE LENGTH(REGEXP_REPLACE(phone_number, '\\D', '', 'g')) >= 10
    `);
    await client.query(`RELEASE SAVEPOINT sp_unique_lead_phone`);
    uniqueIndexReady = true;
  } catch {
    await client.query(`ROLLBACK TO SAVEPOINT sp_unique_lead_phone`).catch(() => {});
  }

  return {
    mergedGroups,
    removedLeads,
    movedCallLogs,
    movedTasks,
    movedDeals,
    movedPayments,
    movedHistory,
    uniqueIndexReady,
    details,
  };
}
