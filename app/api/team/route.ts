import { NextRequest, NextResponse } from "next/server";
import { withClient } from "@/lib/db";
import { requireActiveSession } from "@/lib/auth";
import { isAdmin, isManagerOrAdmin } from "@/lib/rbac";
import { validateStrongPassword } from "@/lib/security";
import bcrypt from "bcryptjs";

const ALLOWED_ROLES = new Set(["sales_rep", "sales_manager", "accounts_ops", "super_admin"]);

export async function GET(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const tenantId = session.tenantId;
  const role = session.role;
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode");

  // Lightweight rep selector list (`?mode=select`) is available to all signed-in team members
  // so Sales Reps can pick a split deal partner without accessing manager-only metrics.
  if (mode === "select") {
    try {
      return await withClient(async (client) => {
        const listRes = await client.query(
          `SELECT id, full_name as "fullName", role, is_active as "isActive"
           FROM users
           WHERE tenant_id = $1 AND is_active = true AND role IN ('sales_rep', 'sales_manager', 'super_admin')
           ORDER BY full_name ASC`,
          [tenantId]
        );
        return NextResponse.json({ users: listRes.rows });
      });
    } catch (error) {
      console.error("[TEAM SELECT GET]", error);
      return NextResponse.json({ error: "Failed to fetch team list" }, { status: 500 });
    }
  }

  if (!isManagerOrAdmin(role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    return await withClient(async (client) => {
      const [res, orgRes] = await Promise.all([
        client.query(
          `SELECT u.id, u.full_name as "fullName", u.email, u.phone_number as "phoneNumber",
                  u.role, u.language, u.is_active as "isActive", u.created_at as "createdAt",
                  COALESCE(u.daily_call_target, 60)::int as "dailyCallTarget",
                  (SELECT COUNT(*)::int FROM leads WHERE assigned_rep_id = u.id AND tenant_id = u.tenant_id) as "assignedLeadsCount",
                  (SELECT COUNT(*)::int FROM call_logs WHERE rep_id = u.id AND tenant_id = u.tenant_id) as "callLogsCount",
                  (SELECT COUNT(*)::int FROM deals WHERE rep_id = u.id AND tenant_id = u.tenant_id) as "dealsCount"
           FROM users u
           WHERE u.tenant_id = $1
           ORDER BY u.created_at ASC`,
          [tenantId]
        ),
        client.query(
          `SELECT COALESCE(plan_tier, 'internal') as "planTier",
                  COALESCE(subscription_status, 'active') as "subscriptionStatus",
                  COALESCE(max_users, 25)::int as "maxUsers",
                  subscription_expires_at as "subscriptionExpiresAt"
           FROM organizations WHERE id = $1 LIMIT 1`,
          [tenantId]
        ),
      ]);

      const users = res.rows.map((r) => ({
        id: r.id,
        fullName: r.fullName,
        email: r.email,
        phoneNumber: r.phoneNumber,
        role: r.role,
        language: r.language,
        dailyCallTarget: r.dailyCallTarget ?? 60,
        isActive: r.isActive,
        createdAt: r.createdAt,
        _count: {
          assignedLeads: r.assignedLeadsCount,
          callLogs: r.callLogsCount,
          deals: r.dealsCount,
        },
      }));

      const activeCount = users.filter((u) => u.isActive).length;
      const org = orgRes.rows[0];
      return NextResponse.json({
        users,
        seatUsage: {
          used: activeCount,
          max: Number(org?.maxUsers ?? 25),
          planTier: org?.planTier || "internal",
          subscriptionStatus: org?.subscriptionStatus || "active",
          subscriptionExpiresAt: org?.subscriptionExpiresAt ? new Date(org.subscriptionExpiresAt).toISOString() : null,
        },
      });
    });
  } catch (error) {
    console.error("[TEAM_GET_ERROR]", error);
    return NextResponse.json({ error: "Failed to fetch team members" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const tenantId = session.tenantId;
  const role = session.role;

  if (!isAdmin(role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { fullName, email, password, role: userRole, phoneNumber } = body;

    if (!fullName || !email || !password || !userRole) {
      return NextResponse.json(
        { error: "fullName, email, password, and role are required" },
        { status: 400 }
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
    }

    if (!ALLOWED_ROLES.has(String(userRole).trim())) {
      return NextResponse.json({ error: "Invalid role specified" }, { status: 400 });
    }

    const pwCheck = validateStrongPassword(password);
    if (!pwCheck.valid) {
      return NextResponse.json({ error: pwCheck.error }, { status: 400 });
    }

    return await withClient(async (client) => {
      const seatCheck = await client.query(
        `SELECT COALESCE(o.max_users, 25)::int as "maxUsers",
                (SELECT COUNT(*)::int FROM users WHERE tenant_id = $1 AND is_active = true) as "activeUsers"
         FROM organizations o WHERE o.id = $1 LIMIT 1`,
        [tenantId]
      );
      if (seatCheck.rows.length > 0) {
        const { maxUsers, activeUsers } = seatCheck.rows[0];
        if (Number(activeUsers) >= Number(maxUsers)) {
          return NextResponse.json(
            {
              error: `Seat limit reached (${activeUsers}/${maxUsers} active users). Upgrade your plan or deactivate an unused user to add more members.`,
            },
            { status: 403 }
          );
        }
      }

      const existing = await client.query(
        "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
        [cleanEmail]
      );
      if (existing.rows.length > 0) {
        return NextResponse.json(
          { error: "A user with this email already exists" },
          { status: 409 }
        );
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const insertRes = await client.query(
        `INSERT INTO users (tenant_id, full_name, email, password_hash, role, phone_number, is_active, must_change_password, token_version)
         VALUES ($1, $2, $3, $4, $5, $6, true, true, 1)
         RETURNING id, full_name as "fullName", email, phone_number as "phoneNumber",
                   role, is_active as "isActive", created_at as "createdAt"`,
        [tenantId, String(fullName).trim(), cleanEmail, passwordHash, String(userRole).trim(), phoneNumber ? String(phoneNumber).trim() : null]
      );

      return NextResponse.json({ user: insertRes.rows[0] }, { status: 201 });
    });
  } catch (error) {
    console.error("[TEAM POST]", error);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
}
