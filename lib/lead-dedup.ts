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
  norm_phone: string;
  contact_name: string | null;
  company_name: string | null;
  website_url: string | null;
  business_vertical: string | null;
  service_type: string | null;
  assigned_rep_id: string | null;
  assigned_by_id: string | null;
  first_assigned_rep_id: string | null;
  first_assigned_by_id: string | null;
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
     ORDER BY COUNT(*) DESC, norm_phone ASC`,
    [tenantId]
  );

  let extraRowsCount = 0;
  for (const row of res.rows) {
    extraRowsCount += Math.max(0, (row.cnt as number) - 1);
  }

  const normPhones = res.rows.slice(0, 50).map((r) => r.norm_phone as string);
  const groups: DuplicateGroupSummary[] = [];

  if (normPhones.length > 0) {
    const candRes = await client.query<LeadCandidateRow>(
      `SELECT l.id, l.phone_number,
              RIGHT(REGEXP_REPLACE(l.phone_number, '\\D', '', 'g'), 10) as norm_phone,
              l.contact_name, l.company_name, l.status, l.updated_at, l.created_at,
              (SELECT COUNT(*)::int FROM deals d WHERE d.lead_id = l.id AND d.tenant_id = l.tenant_id) as deals_count
       FROM leads l
       WHERE l.tenant_id = $1
         AND RIGHT(REGEXP_REPLACE(l.phone_number, '\\D', '', 'g'), 10) = ANY($2::text[])
       ORDER BY
         (CASE WHEN COALESCE(NULLIF(TRIM(l.company_name), ''), NULLIF(TRIM(l.contact_name), '')) IS NOT NULL THEN 0 ELSE 1 END) ASC,
         (SELECT COUNT(*) FROM deals d WHERE d.lead_id = l.id AND d.tenant_id = l.tenant_id) DESC,
         (CASE WHEN LOWER(l.status) NOT IN ('new', 'uncontacted') THEN 0 ELSE 1 END) ASC,
         l.updated_at DESC,
         l.created_at DESC`,
      [tenantId, normPhones]
    );

    const byPhone = new Map<string, LeadCandidateRow[]>();
    for (const row of candRes.rows) {
      const list = byPhone.get(row.norm_phone) || [];
      list.push(row);
      byPhone.set(row.norm_phone, list);
    }

    for (const normPhone of normPhones) {
      const candidates = byPhone.get(normPhone) || [];
      if (candidates.length > 1) {
        const winner = candidates[0];
        const losers = candidates.slice(1);
        groups.push({
          normalizedPhone: normPhone,
          count: candidates.length,
          winnerId: winner.id,
          winnerTitle:
            winner.company_name?.trim() ||
            winner.contact_name?.trim() ||
            winner.phone_number,
          loserIds: losers.map((l) => l.id),
        });
      }
    }
  }

  return {
    duplicateGroupsCount: res.rows.length,
    extraRowsCount,
    groups,
  };
}

export async function mergeDuplicateLeadsForTenant(
  client: PoolClient,
  tenantId: string
): Promise<DeduplicationResult> {
  // Ensure new attribution columns exist even if schema cache was initialized earlier
  await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS assigned_by_id UUID;`).catch(() => {});
  await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS first_assigned_by_id UUID;`).catch(() => {});

  const dupRes = await client.query(
    `SELECT RIGHT(REGEXP_REPLACE(phone_number, '\\D', '', 'g'), 10) as norm_phone
     FROM leads
     WHERE tenant_id = $1
       AND LENGTH(REGEXP_REPLACE(phone_number, '\\D', '', 'g')) >= 10
     GROUP BY RIGHT(REGEXP_REPLACE(phone_number, '\\D', '', 'g'), 10)
     HAVING COUNT(*) > 1`,
    [tenantId]
  );

  const dupPhones = dupRes.rows.map((r) => r.norm_phone as string);
  if (dupPhones.length === 0) {
    let uniqueIndexReady = false;
    await client.query("SAVEPOINT sp_unique_lead_phone");
    try {
      await client.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_tenant_norm_phone
        ON leads (tenant_id, (RIGHT(REGEXP_REPLACE(phone_number, '\\D', '', 'g'), 10)))
        WHERE LENGTH(REGEXP_REPLACE(phone_number, '\\D', '', 'g')) >= 10
      `);
      await client.query("RELEASE SAVEPOINT sp_unique_lead_phone");
      uniqueIndexReady = true;
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT sp_unique_lead_phone").catch(() => {});
    }

    return {
      mergedGroups: 0,
      removedLeads: 0,
      movedCallLogs: 0,
      movedTasks: 0,
      movedDeals: 0,
      movedPayments: 0,
      movedHistory: 0,
      uniqueIndexReady,
      details: [],
    };
  }

  // Fetch all duplicate rows for this tenant in one bulk query (eliminates N+1 roundtrips)
  const allCandRes = await client.query<LeadCandidateRow>(
    `SELECT l.id, l.phone_number,
            RIGHT(REGEXP_REPLACE(l.phone_number, '\\D', '', 'g'), 10) as norm_phone,
            l.contact_name, l.company_name, l.website_url,
            l.business_vertical, l.service_type, l.assigned_rep_id, l.assigned_by_id,
            l.first_assigned_rep_id, l.first_assigned_by_id, l.first_assigned_at,
            l.status, COALESCE(l.is_interested, false) as is_interested,
            l.custom_metadata, l.created_at, l.updated_at,
            COALESCE(dc.cnt, 0)::int as deals_count
     FROM leads l
     LEFT JOIN (
       SELECT lead_id, COUNT(*)::int as cnt
       FROM deals
       WHERE tenant_id = $1
       GROUP BY lead_id
     ) dc ON dc.lead_id = l.id
     WHERE l.tenant_id = $1
       AND RIGHT(REGEXP_REPLACE(l.phone_number, '\\D', '', 'g'), 10) = ANY($2::text[])
     ORDER BY
       (CASE WHEN COALESCE(NULLIF(TRIM(l.company_name), ''), NULLIF(TRIM(l.contact_name), '')) IS NOT NULL THEN 0 ELSE 1 END) ASC,
       COALESCE(dc.cnt, 0) DESC,
       (CASE WHEN LOWER(l.status) NOT IN ('new', 'uncontacted') THEN 0 ELSE 1 END) ASC,
       l.updated_at DESC,
       l.created_at DESC
     FOR UPDATE OF l`,
    [tenantId, dupPhones]
  );

  const byPhone = new Map<string, LeadCandidateRow[]>();
  for (const row of allCandRes.rows) {
    const list = byPhone.get(row.norm_phone) || [];
    list.push(row);
    byPhone.set(row.norm_phone, list);
  }

  let hasPushToDial = false;
  try {
    const ptCheck = await client.query(
      `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'push_to_dial_jobs' LIMIT 1`
    );
    hasPushToDial = ptCheck.rows.length > 0;
  } catch {
    hasPushToDial = false;
  }

  let mergedGroups = 0;
  let removedLeads = 0;
  let movedCallLogs = 0;
  let movedTasks = 0;
  let movedDeals = 0;
  let movedPayments = 0;
  let movedHistory = 0;
  const details: DuplicateGroupSummary[] = [];

  // Bulk mapping arrays (loserId -> winnerId) so child tables can be re-parented in 1 query per table!
  const allLoserIds: string[] = [];
  const allWinnerForLoser: string[] = [];
  const allWinnerIdsToRecalc: string[] = [];

  for (const normPhone of dupPhones) {
    const rows = byPhone.get(normPhone) || [];
    if (rows.length < 2) continue;

    const winner = rows[0];
    const losers = rows.slice(1);
    const loserIds = losers.map((l) => l.id);

    for (const lid of loserIds) {
      allLoserIds.push(lid);
      allWinnerForLoser.push(winner.id);
    }
    allWinnerIdsToRecalc.push(winner.id);

    const pickFirst = (getter: (r: LeadCandidateRow) => string | null | undefined) => {
      for (const r of rows) {
        const val = getter(r)?.trim();
        if (val) return val;
      }
      return null;
    };

    const mergedMeta: Record<string, any> = {};
    for (let i = rows.length - 1; i >= 0; i--) {
      const m = rows[i].custom_metadata;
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

    const repOwnerRow = rows.find((r) => Boolean(r.assigned_rep_id));
    const mergedAssignedRep = repOwnerRow?.assigned_rep_id || null;
    const mergedAssignedBy = repOwnerRow?.assigned_by_id || null;
    const firstOwnerRow = rows.find((r) => Boolean(r.first_assigned_rep_id)) || repOwnerRow;
    const mergedFirstAssignedRep = firstOwnerRow?.first_assigned_rep_id || mergedAssignedRep;
    const mergedFirstAssignedBy = firstOwnerRow?.first_assigned_by_id || mergedAssignedBy;
    const mergedFirstAssignedAt = firstOwnerRow?.first_assigned_at || null;
    const mergedInterested = rows.some((r) => Boolean(r.is_interested));

    await client.query(
      `UPDATE leads
       SET phone_number = $1,
           contact_name = $2,
           company_name = $3,
           website_url = $4,
           business_vertical = $5,
           service_type = $6,
           assigned_rep_id = COALESCE(assigned_rep_id, $7),
           assigned_by_id = COALESCE(assigned_by_id, $8),
           first_assigned_rep_id = COALESCE(first_assigned_rep_id, $9),
           first_assigned_by_id = COALESCE(first_assigned_by_id, $10),
           first_assigned_at = COALESCE(first_assigned_at, $11),
           status = $12,
           is_interested = $13,
           custom_metadata = $14::jsonb,
           updated_at = NOW()
       WHERE id = $15 AND tenant_id = $16`,
      [
        normPhone,
        pickFirst((r) => r.contact_name),
        pickFirst((r) => r.company_name),
        pickFirst((r) => r.website_url),
        pickFirst((r) => r.business_vertical),
        mergeServiceTypes(rows.map((r) => r.service_type)),
        mergedAssignedRep,
        mergedAssignedBy,
        mergedFirstAssignedRep,
        mergedFirstAssignedBy,
        mergedFirstAssignedAt,
        bestStatus,
        mergedInterested,
        JSON.stringify(mergedMeta),
        winner.id,
        tenantId,
      ]
    );

    mergedGroups += 1;
    if (details.length < 50) {
      details.push({
        normalizedPhone: normPhone,
        count: rows.length,
        winnerId: winner.id,
        winnerTitle:
          pickFirst((r) => r.company_name) ||
          pickFirst((r) => r.contact_name) ||
          normPhone,
        loserIds,
      });
    }
  }

  if (allLoserIds.length > 0) {
    // Re-parent all child rows in 1 bulk UPDATE per table using unnest mapping
    const [clRes, stRes, dlRes, payRes, histRes] = await Promise.all([
      client.query(
        `UPDATE call_logs AS c
         SET lead_id = m.winner_id
         FROM unnest($1::uuid[], $2::uuid[]) AS m(loser_id, winner_id)
         WHERE c.tenant_id = $3 AND c.lead_id = m.loser_id`,
        [allLoserIds, allWinnerForLoser, tenantId]
      ),
      client.query(
        `UPDATE scheduled_tasks AS s
         SET lead_id = m.winner_id
         FROM unnest($1::uuid[], $2::uuid[]) AS m(loser_id, winner_id)
         WHERE s.tenant_id = $3 AND s.lead_id = m.loser_id`,
        [allLoserIds, allWinnerForLoser, tenantId]
      ),
      client.query(
        `UPDATE deals AS d
         SET lead_id = m.winner_id
         FROM unnest($1::uuid[], $2::uuid[]) AS m(loser_id, winner_id)
         WHERE d.tenant_id = $3 AND d.lead_id = m.loser_id`,
        [allLoserIds, allWinnerForLoser, tenantId]
      ),
      client.query(
        `UPDATE payments AS p
         SET lead_id = m.winner_id
         FROM unnest($1::uuid[], $2::uuid[]) AS m(loser_id, winner_id)
         WHERE p.tenant_id = $3 AND p.lead_id = m.loser_id`,
        [allLoserIds, allWinnerForLoser, tenantId]
      ),
      client.query(
        `UPDATE lead_stage_history AS h
         SET lead_id = m.winner_id
         FROM unnest($1::uuid[], $2::uuid[]) AS m(loser_id, winner_id)
         WHERE h.tenant_id = $3 AND h.lead_id = m.loser_id`,
        [allLoserIds, allWinnerForLoser, tenantId]
      ),
    ]);

    if (hasPushToDial) {
      await client.query(
        `UPDATE push_to_dial_jobs AS p
         SET lead_id = m.winner_id
         FROM unnest($1::uuid[], $2::uuid[]) AS m(loser_id, winner_id)
         WHERE p.tenant_id = $3 AND p.lead_id = m.loser_id`,
        [allLoserIds, allWinnerForLoser, tenantId]
      );
    }

    movedCallLogs = clRes.rowCount || 0;
    movedTasks = stRes.rowCount || 0;
    movedDeals = dlRes.rowCount || 0;
    movedPayments = payRes.rowCount || 0;
    movedHistory = histRes.rowCount || 0;

    // Recalculate exact rnr_count on all surviving winners in bulk
    await client.query(
      `UPDATE leads AS l
       SET rnr_count = COALESCE((
         SELECT COUNT(*)::int
         FROM call_logs c
         WHERE c.lead_id = l.id AND c.tenant_id = l.tenant_id
           AND c.disposition IN ('RNR', 'Ringing No Response', 'Ring No Response')
       ), 0)
       WHERE l.tenant_id = $1 AND l.id = ANY($2::uuid[])`,
      [tenantId, allWinnerIdsToRecalc]
    );

    // Delete now-orphaned duplicate loser rows
    const delRes = await client.query(
      `DELETE FROM leads WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
      [tenantId, allLoserIds]
    );
    removedLeads = delRes.rowCount || 0;
  }

  let uniqueIndexReady = false;
  await client.query("SAVEPOINT sp_unique_lead_phone");
  try {
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_tenant_norm_phone
      ON leads (tenant_id, (RIGHT(REGEXP_REPLACE(phone_number, '\\D', '', 'g'), 10)))
      WHERE LENGTH(REGEXP_REPLACE(phone_number, '\\D', '', 'g')) >= 10
    `);
    await client.query("RELEASE SAVEPOINT sp_unique_lead_phone");
    uniqueIndexReady = true;
  } catch {
    await client.query("ROLLBACK TO SAVEPOINT sp_unique_lead_phone").catch(() => {});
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
