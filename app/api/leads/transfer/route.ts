import { NextRequest, NextResponse } from "next/server";
import { withClient } from "@/lib/db";
import { requireActiveSession } from "@/lib/auth";
import { isManagerOrAdmin } from "@/lib/rbac";
import { filterValidUuids, isValidUuid } from "@/lib/security";

export async function POST(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isManagerOrAdmin(session.role)) {
    return NextResponse.json(
      { error: "Forbidden: Only Level 2 Sales Managers and Level 3 Super Admins can transfer leads." },
      { status: 403 }
    );
  }

  const tenantId = session.tenantId;
  const actorId = session.sub;

  try {
    const body = await request.json();
    const leadIds = filterValidUuids(body.leadIds);
    const targetRepId = typeof body.targetRepId === "string" ? body.targetRepId.trim() : "";
    const reason =
      typeof body.reason === "string" && body.reason.trim()
        ? body.reason.trim().slice(0, 300)
        : null;

    if (leadIds.length === 0) {
      return NextResponse.json({ error: "No valid lead IDs provided." }, { status: 400 });
    }
    if (!isValidUuid(targetRepId)) {
      return NextResponse.json({ error: "Valid targetRepId is required." }, { status: 400 });
    }

    return await withClient(async (client) => {
      await client.query("BEGIN");
      try {
        const targetRepRes = await client.query(
          `SELECT id, full_name as "fullName"
           FROM users
           WHERE id = $1 AND tenant_id = $2 AND is_active = true
           LIMIT 1`,
          [targetRepId, tenantId]
        );

        if (targetRepRes.rows.length === 0) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            { error: "Target representative not found or inactive." },
            { status: 404 }
          );
        }

        const targetRep = targetRepRes.rows[0];

        const existingLeadsRes = await client.query(
          `SELECT l.id, l.assigned_rep_id as "oldRepId", u.full_name as "oldRepName", l.status
           FROM leads l
           LEFT JOIN users u ON l.assigned_rep_id = u.id AND u.tenant_id = l.tenant_id
           WHERE l.id = ANY($1::uuid[]) AND l.tenant_id = $2`,
          [leadIds, tenantId]
        );

        if (existingLeadsRes.rows.length === 0) {
          await client.query("ROLLBACK");
          return NextResponse.json({ error: "No matching leads found." }, { status: 404 });
        }

        const validLeadIds = existingLeadsRes.rows.map((r: { id: string }) => r.id);

        // 1. Transfer lead ownership WITHOUT resetting status, rnr_count, is_interested, or call history
        await client.query(
          `UPDATE leads
           SET assigned_rep_id = $1,
               assigned_by_id = $2,
               first_assigned_rep_id = COALESCE(first_assigned_rep_id, $1),
               first_assigned_by_id = COALESCE(first_assigned_by_id, $2),
               first_assigned_at = COALESCE(first_assigned_at, NOW()),
               assigned_at = NOW(),
               history_hidden_before = NULL,
               updated_at = NOW()
           WHERE id = ANY($3::uuid[]) AND tenant_id = $4`,
          [targetRepId, actorId, validLeadIds, tenantId]
        );

        // 2. Move pending callbacks & demos so the receiving rep sees them in their Task queue immediately
        await client.query(
          `UPDATE scheduled_tasks
           SET rep_id = $1,
               updated_at = NOW()
           WHERE lead_id = ANY($2::uuid[]) AND tenant_id = $3 AND status = 'pending'`,
          [targetRepId, validLeadIds, tenantId]
        );

        // 3. Move open (non-closed) pipeline deals to the receiving rep; keep already-closed deals untouched
        await client.query(
          `UPDATE deals
           SET rep_id = $1,
               updated_at = NOW()
           WHERE lead_id = ANY($2::uuid[]) AND tenant_id = $3
             AND stage NOT IN ('closed_won', 'closed_lost', 'won', 'lost')`,
          [targetRepId, validLeadIds, tenantId]
        );

        // 4. Record audit entry in lead_stage_history so full transfer context stays in the dossier timeline
        const actorName = session.fullName || "Manager";
        for (const row of existingLeadsRes.rows as Array<{
          id: string;
          oldRepId: string | null;
          oldRepName: string | null;
        }>) {
          const fromLabel = row.oldRepName || "Unassigned";
          const noteText = reason
            ? `Transferred from ${fromLabel} to ${targetRep.fullName} by ${actorName} — Reason: ${reason}`
            : `Transferred from ${fromLabel} to ${targetRep.fullName} by ${actorName}`;
          const metaJson = JSON.stringify({
            transfer: true,
            fromRepId: row.oldRepId,
            fromRepName: fromLabel,
            toRepId: targetRep.id,
            toRepName: targetRep.fullName,
            transferredBy: actorId,
            reason,
          });
          await client.query(
            `INSERT INTO lead_stage_history (tenant_id, lead_id, rep_id, stage_name, stage_type, notes, metadata, created_at)
             VALUES ($1, $2, $3, 'Lead Transferred', 'transfer', $4, $5::jsonb, NOW())`,
            [tenantId, row.id, targetRep.id, noteText, metaJson]
          ).catch(() => {});
        }

        await client.query("COMMIT");
        return NextResponse.json({
          success: true,
          count: validLeadIds.length,
          targetRep: { id: targetRep.id, fullName: targetRep.fullName },
          message: `Transferred ${validLeadIds.length} lead(s) with full history to ${targetRep.fullName}.`,
        });
      } catch (txErr) {
        await client.query("ROLLBACK").catch(() => {});
        throw txErr;
      }
    });
  } catch (error) {
    console.error("[LEADS TRANSFER]", error);
    return NextResponse.json({ error: "Failed to transfer leads" }, { status: 500 });
  }
}
