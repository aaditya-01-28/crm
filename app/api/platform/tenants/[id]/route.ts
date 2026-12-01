import { NextRequest, NextResponse } from "next/server";
import { withClient } from "@/lib/db";
import { requireActiveSession } from "@/lib/auth";
import { isValidUuid } from "@/lib/security";
import {
  ALLOWED_PLAN_TIERS,
  ALLOWED_SUBSCRIPTION_STATUSES,
  isPlatformOwnerEmail,
} from "@/lib/plans";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await requireActiveSession(request);
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPlatformOwnerEmail(session.email)) {
    return NextResponse.json({ error: "Forbidden: Platform Owner access required." }, { status: 403 });
  }
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid organization ID" }, { status: 400 });
  }

  try {
    return await withClient(async (client) => {
      const [orgRes, usersRes] = await Promise.all([
        client.query(
          `SELECT o.id, o.name, o.subdomain,
                  COALESCE(o.plan_tier, 'internal') as "planTier",
                  COALESCE(o.is_active, true) as "isActive",
                  COALESCE(o.subscription_status, 'active') as "subscriptionStatus",
                  COALESCE(o.max_users, 25)::int as "maxUsers",
                  COALESCE(o.max_leads, 50000)::int as "maxLeads",
                  o.subscription_expires_at as "subscriptionExpiresAt",
                  o.brand_logo_url as "brandLogoUrl",
                  o.brand_primary_color as "brandPrimaryColor",
                  o.whatsapp_pitch_template as "whatsappPitchTemplate",
                  o.support_email as "supportEmail",
                  o.billing_notes as "billingNotes",
                  o.created_at as "createdAt",
                  (SELECT COUNT(*)::int FROM users u WHERE u.tenant_id = o.id AND u.is_active = true) as "activeUsersCount",
                  (SELECT COUNT(*)::int FROM leads l WHERE l.tenant_id = o.id) as "leadsCount",
                  (SELECT COUNT(*)::int FROM deals d WHERE d.tenant_id = o.id) as "dealsCount",
                  (SELECT COUNT(*)::int FROM call_logs c WHERE c.tenant_id = o.id) as "callsCount"
           FROM organizations o
           WHERE o.id = $1
           LIMIT 1`,
          [id]
        ),
        client.query(
          `SELECT id, full_name as "fullName", email, role,
                  phone_number as "phoneNumber", is_active as "isActive",
                  last_login_at as "lastLoginAt", created_at as "createdAt"
           FROM users
           WHERE tenant_id = $1
           ORDER BY created_at ASC`,
          [id]
        ),
      ]);

      if (orgRes.rows.length === 0) {
        return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
      }

      return NextResponse.json({
        tenant: orgRes.rows[0],
        users: usersRes.rows,
      });
    });
  } catch (error) {
    console.error("[PLATFORM_TENANT_GET]", error);
    return NextResponse.json({ error: "Failed to load workspace details" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await requireActiveSession(request);
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPlatformOwnerEmail(session.email)) {
    return NextResponse.json({ error: "Forbidden: Platform Owner access required." }, { status: 403 });
  }
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid organization ID" }, { status: 400 });
  }

  try {
    const body = await request.json();
    const {
      name,
      planTier,
      isActive,
      subscriptionStatus,
      maxUsers,
      maxLeads,
      subscriptionExpiresAt,
      billingNotes,
    } = body;

    if (planTier !== undefined && !ALLOWED_PLAN_TIERS.has(String(planTier).toLowerCase().trim())) {
      return NextResponse.json({ error: "Invalid planTier" }, { status: 400 });
    }
    if (
      subscriptionStatus !== undefined &&
      !ALLOWED_SUBSCRIPTION_STATUSES.has(String(subscriptionStatus).toLowerCase().trim())
    ) {
      return NextResponse.json({ error: "Invalid subscriptionStatus" }, { status: 400 });
    }

    return await withClient(async (client) => {
      await client.query("BEGIN");
      try {
        const existingRes = await client.query(
          `SELECT id, name, plan_tier as "planTier", is_active as "isActive",
                  subscription_status as "subscriptionStatus", max_users as "maxUsers",
                  max_leads as "maxLeads", subscription_expires_at as "subscriptionExpiresAt",
                  billing_notes as "billingNotes"
           FROM organizations WHERE id = $1 FOR UPDATE`,
          [id]
        );
        if (existingRes.rows.length === 0) {
          await client.query("ROLLBACK");
          return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
        }

        const existing = existingRes.rows[0];
        const nextName = typeof name === "string" && name.trim() ? name.trim() : existing.name;
        const nextTier =
          planTier !== undefined ? String(planTier).toLowerCase().trim() : existing.planTier;
        const nextIsActive = typeof isActive === "boolean" ? isActive : existing.isActive;
        const nextStatus =
          subscriptionStatus !== undefined
            ? String(subscriptionStatus).toLowerCase().trim()
            : existing.subscriptionStatus;
        const nextMaxUsers =
          typeof maxUsers === "number" && maxUsers >= 1 ? Math.floor(maxUsers) : existing.maxUsers;
        const nextMaxLeads =
          typeof maxLeads === "number" && maxLeads >= 100 ? Math.floor(maxLeads) : existing.maxLeads;
        const nextNotes =
          billingNotes !== undefined
            ? typeof billingNotes === "string" && billingNotes.trim()
              ? billingNotes.trim()
              : null
            : existing.billingNotes;

        let nextExpires = existing.subscriptionExpiresAt;
        if (subscriptionExpiresAt !== undefined) {
          if (subscriptionExpiresAt === null || subscriptionExpiresAt === "") {
            nextExpires = null;
          } else {
            const d = new Date(subscriptionExpiresAt);
            if (Number.isNaN(d.getTime())) {
              await client.query("ROLLBACK");
              return NextResponse.json({ error: "Invalid subscriptionExpiresAt date" }, { status: 400 });
            }
            nextExpires = d;
          }
        }

        const updateRes = await client.query(
          `UPDATE organizations
           SET name = $1, plan_tier = $2, is_active = $3, subscription_status = $4,
               max_users = $5, max_leads = $6, subscription_expires_at = $7, billing_notes = $8
           WHERE id = $9
           RETURNING id, name, plan_tier as "planTier", is_active as "isActive",
                     subscription_status as "subscriptionStatus", max_users as "maxUsers",
                     max_leads as "maxLeads", subscription_expires_at as "subscriptionExpiresAt",
                     billing_notes as "billingNotes"`,
          [
            nextName,
            nextTier,
            nextIsActive,
            nextStatus,
            nextMaxUsers,
            nextMaxLeads,
            nextExpires,
            nextNotes,
            id,
          ]
        );

        // Revoke active sessions for all users in the org if suspended or expired
        if (!nextIsActive || nextStatus === "suspended" || nextStatus === "expired") {
          await client.query(
            "UPDATE users SET token_version = COALESCE(token_version, 1) + 1 WHERE tenant_id = $1",
            [id]
          );
        }

        await client.query("COMMIT");
        return NextResponse.json({ tenant: updateRes.rows[0] });
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      }
    });
  } catch (error) {
    console.error("[PLATFORM_TENANT_PATCH]", error);
    return NextResponse.json({ error: "Failed to update workspace" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await requireActiveSession(request);
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPlatformOwnerEmail(session.email)) {
    return NextResponse.json({ error: "Forbidden: Platform Owner access required." }, { status: 403 });
  }
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid organization ID" }, { status: 400 });
  }
  if (id === session.tenantId) {
    return NextResponse.json(
      { error: "Cannot delete your own active platform workspace." },
      { status: 400 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const confirmName = typeof body?.confirmName === "string" ? body.confirmName.trim() : "";

    return await withClient(async (client) => {
      await client.query("BEGIN");
      try {
        const orgRes = await client.query(
          `SELECT id, name, COALESCE(plan_tier, 'internal') as "planTier"
           FROM organizations WHERE id = $1 FOR UPDATE`,
          [id]
        );
        if (orgRes.rows.length === 0) {
          await client.query("ROLLBACK");
          return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
        }

        const org = orgRes.rows[0];
        if (org.planTier === "internal") {
          await client.query("ROLLBACK");
          return NextResponse.json(
            { error: "Internal platform workspaces cannot be deleted." },
            { status: 400 }
          );
        }

        if (!confirmName || confirmName !== String(org.name).trim()) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            { error: "Workspace name confirmation does not match." },
            { status: 400 }
          );
        }

        await client.query("DELETE FROM deal_splits WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM payments WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM deals WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM call_logs WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM lead_stage_history WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM scheduled_tasks WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM push_to_dial_jobs WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM password_reset_requests WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM leads WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM users WHERE tenant_id = $1", [id]);
        await client.query("DELETE FROM organizations WHERE id = $1", [id]);

        await client.query("COMMIT");
        return NextResponse.json({ success: true, deletedId: id, deletedName: org.name });
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      }
    });
  } catch (error) {
    console.error("[PLATFORM_TENANT_DELETE]", error);
    return NextResponse.json({ error: "Failed to delete workspace" }, { status: 500 });
  }
}
