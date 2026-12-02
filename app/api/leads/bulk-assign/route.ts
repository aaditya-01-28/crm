import { NextRequest, NextResponse } from "next/server";
import { withClient } from "@/lib/db";
import { can } from "@/lib/rbac";
import { requireActiveSession } from "@/lib/auth";
import { filterValidUuids, isValidUuid } from "@/lib/security";

export async function POST(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.role || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tenantId = session.tenantId;
  const role = session.role;
  const assignerId = session.sub;

  if (!can(role, "leads:assign")) {
    return NextResponse.json(
      { error: "Forbidden: Only Level 2 (Manager) and Level 3 (Admin) can assign leads." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const { repId, mode, repIds } = body;
    const leadIds = filterValidUuids(body?.leadIds);

    if (leadIds.length === 0) {
      return NextResponse.json(
        { error: "No valid lead IDs selected for assignment" },
        { status: 400 }
      );
    }

    return await withClient(async (client) => {
      await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS assigned_by_id UUID;`).catch(() => {});
      await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS first_assigned_by_id UUID;`).catch(() => {});
      await client.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS history_hidden_before TIMESTAMPTZ;`).catch(() => {});

      const actorName = session.fullName || "Manager";
      const prevLeadsRes = await client.query(
        `SELECT l.id, l.assigned_rep_id as "oldRepId", u.full_name as "oldRepName"
         FROM leads l
         LEFT JOIN users u ON l.assigned_rep_id = u.id AND u.tenant_id = l.tenant_id
         WHERE l.id = ANY($1::uuid[]) AND l.tenant_id = $2`,
        [leadIds, tenantId]
      );
      const prevLeadMap = new Map<string, { oldRepId: string | null; oldRepName: string | null }>();
      for (const r of prevLeadsRes.rows as Array<{ id: string; oldRepId: string | null; oldRepName: string | null }>) {
        prevLeadMap.set(r.id, { oldRepId: r.oldRepId, oldRepName: r.oldRepName });
      }

      // Mode 1: Round Robin Distribution
      if (mode === "round_robin") {
        const requestedRepIds = filterValidUuids(repIds);
        let targetRepIds: string[] = [];

        if (requestedRepIds.length > 0) {
          const verifiedRepsRes = await client.query(
            "SELECT id FROM users WHERE id = ANY($1::uuid[]) AND tenant_id = $2 AND is_active = true",
            [requestedRepIds, tenantId]
          );
          targetRepIds = verifiedRepsRes.rows.map((r: any) => r.id);
        } else {
          const activeRepsRes = await client.query(
            "SELECT id FROM users WHERE tenant_id = $1 AND role = 'sales_rep' AND is_active = true",
            [tenantId]
          );
          targetRepIds = activeRepsRes.rows.map((r: any) => r.id);
        }

        if (targetRepIds.length === 0) {
          return NextResponse.json(
            { error: "No active representatives available in this workspace for round-robin assignment." },
            { status: 400 }
          );
        }

        const repAssignments = leadIds.map((_, i) => targetRepIds[i % targetRepIds.length]);

        const updateRes = await client.query(
          `UPDATE leads AS l
           SET assigned_rep_id = v.rep_id,
               assigned_by_id = $4,
               first_assigned_rep_id = COALESCE(l.first_assigned_rep_id, v.rep_id),
               first_assigned_by_id = COALESCE(l.first_assigned_by_id, $4),
               first_assigned_at = COALESCE(l.first_assigned_at, NOW()),
               assigned_at = NOW(),
               history_hidden_before = CASE
                 WHEN l.assigned_rep_id IS DISTINCT FROM v.rep_id THEN NOW()
                 ELSE l.history_hidden_before
               END,
               status = CASE
                 WHEN l.assigned_rep_id IS DISTINCT FROM v.rep_id THEN 'new'
                 ELSE l.status
               END,
               rnr_count = CASE
                 WHEN l.assigned_rep_id IS DISTINCT FROM v.rep_id THEN 0
                 ELSE l.rnr_count
               END,
               is_interested = CASE
                 WHEN l.assigned_rep_id IS DISTINCT FROM v.rep_id THEN false
                 ELSE l.is_interested
               END,
               updated_at = NOW()
           FROM unnest($1::uuid[], $2::uuid[]) AS v(lead_id, rep_id)
           WHERE l.id = v.lead_id AND l.tenant_id = $3`,
          [leadIds, repAssignments, tenantId, assignerId]
        );

        const assignedCount = updateRes.rowCount || 0;
        const repNamesRes = await client.query(
          `SELECT id, full_name as "fullName" FROM users WHERE id = ANY($1::uuid[]) AND tenant_id = $2`,
          [targetRepIds, tenantId]
        ).catch(() => ({ rows: [] }));
        const repNameById = new Map<string, string>();
        for (const u of repNamesRes.rows as Array<{ id: string; fullName: string }>) {
          repNameById.set(u.id, u.fullName);
        }
        for (let i = 0; i < leadIds.length; i++) {
          const lid = leadIds[i];
          const toRepId = repAssignments[i];
          const prev = prevLeadMap.get(lid);
          if (!prev) continue;
          const toRepName = repNameById.get(toRepId) || "Representative";
          const isReassign = Boolean(prev.oldRepId && prev.oldRepId !== toRepId);
          const stageName = isReassign ? "Lead Reassigned" : "Lead Assigned";
          const noteText = isReassign
            ? `Reassigned from ${prev.oldRepName || "Previous Rep"} to ${toRepName} by ${actorName}`
            : `Assigned to ${toRepName} by ${actorName}`;
          await client.query(
            `INSERT INTO lead_stage_history (tenant_id, lead_id, rep_id, stage_name, stage_type, notes, metadata, created_at)
             VALUES ($1, $2, $3, $4, 'reassignment', $5, $6::jsonb, NOW())`,
            [
              tenantId,
              lid,
              toRepId,
              stageName,
              noteText,
              JSON.stringify({
                reassignment: isReassign,
                fromRepId: prev.oldRepId,
                fromRepName: prev.oldRepName || "Unassigned",
                toRepId,
                toRepName,
                actorId: assignerId,
                actorName,
              }),
            ]
          ).catch(() => {});
        }

        return NextResponse.json({
          success: true,
          count: assignedCount,
          message: `Distributed ${assignedCount} leads across ${targetRepIds.length} representatives.`,
        });
      }

      // Mode 2: Unassign Leads
      if (repId === null || repId === "unassigned") {
        const updateRes = await client.query(
          "UPDATE leads SET assigned_rep_id = NULL, assigned_by_id = NULL, assigned_at = NULL, updated_at = NOW() WHERE id = ANY($1::uuid[]) AND tenant_id = $2 RETURNING id",
          [leadIds, tenantId]
        );

        for (const r of updateRes.rows as Array<{ id: string }>) {
          const prev = prevLeadMap.get(r.id);
          const noteText = prev?.oldRepName
            ? `Unassigned from ${prev.oldRepName} by ${actorName}`
            : `Unassigned by ${actorName}`;
          await client.query(
            `INSERT INTO lead_stage_history (tenant_id, lead_id, rep_id, stage_name, stage_type, notes, metadata, created_at)
             VALUES ($1, $2, $3, 'Lead Unassigned', 'reassignment', $4, $5::jsonb, NOW())`,
            [
              tenantId,
              r.id,
              assignerId,
              noteText,
              JSON.stringify({
                reassignment: true,
                fromRepId: prev?.oldRepId || null,
                fromRepName: prev?.oldRepName || "Unassigned",
                toRepId: null,
                toRepName: "Unassigned",
                actorId: assignerId,
                actorName,
              }),
            ]
          ).catch(() => {});
        }

        return NextResponse.json({
          success: true,
          count: updateRes.rowCount || 0,
          message: `Unassigned ${updateRes.rowCount || 0} leads.`,
        });
      }

      // Mode 3: Assign to specific representative
      if (isValidUuid(repId)) {
        const cleanRepId = repId.trim();
        const targetRepRes = await client.query(
          "SELECT id, full_name as \"fullName\" FROM users WHERE id = $1 AND tenant_id = $2 AND is_active = true",
          [cleanRepId, tenantId]
        );

        if (targetRepRes.rows.length === 0) {
          return NextResponse.json(
            { error: "Selected representative not found or inactive." },
            { status: 404 }
          );
        }

        const rep = targetRepRes.rows[0];

        const updateRes = await client.query(
          `UPDATE leads
           SET assigned_rep_id = $1,
               assigned_by_id = $4,
               first_assigned_rep_id = COALESCE(first_assigned_rep_id, $1),
               first_assigned_by_id = COALESCE(first_assigned_by_id, $4),
               first_assigned_at = COALESCE(first_assigned_at, NOW()),
               assigned_at = NOW(),
               history_hidden_before = CASE
                 WHEN assigned_rep_id IS DISTINCT FROM $1 THEN NOW()
                 ELSE history_hidden_before
               END,
               status = CASE
                 WHEN assigned_rep_id IS DISTINCT FROM $1 THEN 'new'
                 ELSE status
               END,
               rnr_count = CASE
                 WHEN assigned_rep_id IS DISTINCT FROM $1 THEN 0
                 ELSE rnr_count
               END,
               is_interested = CASE
                 WHEN assigned_rep_id IS DISTINCT FROM $1 THEN false
                 ELSE is_interested
               END,
               updated_at = NOW()
           WHERE id = ANY($2::uuid[]) AND tenant_id = $3
           RETURNING id`,
          [cleanRepId, leadIds, tenantId, assignerId]
        );

        const totalCount = updateRes.rowCount || 0;

        for (const r of updateRes.rows as Array<{ id: string }>) {
          const prev = prevLeadMap.get(r.id);
          const isReassign = Boolean(prev?.oldRepId && prev.oldRepId !== cleanRepId);
          const stageName = isReassign ? "Lead Reassigned" : "Lead Assigned";
          const noteText = isReassign
            ? `Reassigned from ${prev?.oldRepName || "Previous Rep"} to ${rep.fullName} by ${actorName}`
            : `Assigned to ${rep.fullName} by ${actorName}`;
          await client.query(
            `INSERT INTO lead_stage_history (tenant_id, lead_id, rep_id, stage_name, stage_type, notes, metadata, created_at)
             VALUES ($1, $2, $3, $4, 'reassignment', $5, $6::jsonb, NOW())`,
            [
              tenantId,
              r.id,
              cleanRepId,
              stageName,
              noteText,
              JSON.stringify({
                reassignment: isReassign,
                fromRepId: prev?.oldRepId || null,
                fromRepName: prev?.oldRepName || "Unassigned",
                toRepId: cleanRepId,
                toRepName: rep.fullName,
                actorId: assignerId,
                actorName,
              }),
            ]
          ).catch(() => {});
        }

        return NextResponse.json({
          success: true,
          count: totalCount,
          message: `Assigned ${totalCount} leads to ${rep.fullName}.`,
        });
      }

      return NextResponse.json(
        { error: "Invalid assignment parameters provided." },
        { status: 400 }
      );
    });
  } catch (error) {
    console.error("[BULK_ASSIGN]", error);
    return NextResponse.json(
      { error: "Failed to perform bulk assignment." },
      { status: 500 }
    );
  }
}
