import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { withClient } from "@/lib/db";
import { requireActiveSession } from "@/lib/auth";
import { getTrustedAppBaseUrl, validateStrongPassword } from "@/lib/security";
import { sendWorkspaceWelcomeEmail } from "@/lib/mail";
import {
  ALLOWED_PLAN_TIERS,
  PLAN_CATALOG,
  isPlatformOwnerEmail,
  normalizePlanTier,
} from "@/lib/plans";

export async function GET(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPlatformOwnerEmail(session.email)) {
    return NextResponse.json({ error: "Forbidden: Platform Owner access required." }, { status: 403 });
  }

  try {
    return await withClient(async (client) => {
      const res = await client.query(
        `SELECT o.id, o.name, o.subdomain,
                COALESCE(o.plan_tier, 'internal') as "planTier",
                COALESCE(o.is_active, true) as "isActive",
                COALESCE(o.subscription_status, 'active') as "subscriptionStatus",
                COALESCE(o.max_users, 25)::int as "maxUsers",
                COALESCE(o.max_leads, 50000)::int as "maxLeads",
                o.subscription_expires_at as "subscriptionExpiresAt",
                o.brand_logo_url as "brandLogoUrl",
                o.brand_primary_color as "brandPrimaryColor",
                o.support_email as "supportEmail",
                o.billing_notes as "billingNotes",
                o.created_at as "createdAt",
                (SELECT COUNT(*)::int FROM users u WHERE u.tenant_id = o.id AND u.is_active = true) as "activeUsersCount",
                (SELECT COUNT(*)::int FROM leads l WHERE l.tenant_id = o.id) as "leadsCount",
                (SELECT COUNT(*)::int FROM deals d WHERE d.tenant_id = o.id) as "dealsCount",
                (SELECT u.email FROM users u WHERE u.tenant_id = o.id AND u.role = 'super_admin' ORDER BY u.created_at ASC LIMIT 1) as "primaryAdminEmail"
         FROM organizations o
         ORDER BY o.created_at DESC`
      );
      return NextResponse.json({ tenants: res.rows });
    });
  } catch (error) {
    console.error("[PLATFORM_TENANTS_GET]", error);
    return NextResponse.json({ error: "Failed to load client workspaces" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isPlatformOwnerEmail(session.email)) {
    return NextResponse.json({ error: "Forbidden: Platform Owner access required." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const {
      orgName,
      adminName,
      adminEmail,
      adminPassword,
      planTier,
      maxUsers,
      maxLeads,
      subscriptionStatus,
      subscriptionExpiresAt,
      trialDays,
      billingNotes,
      supportEmail,
    } = body;

    if (
      typeof orgName !== "string" ||
      typeof adminName !== "string" ||
      typeof adminEmail !== "string" ||
      typeof adminPassword !== "string" ||
      !orgName.trim() ||
      !adminName.trim() ||
      !adminEmail.trim()
    ) {
      return NextResponse.json(
        { error: "orgName, adminName, adminEmail, and adminPassword are required" },
        { status: 400 }
      );
    }

    const cleanEmail = adminEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ error: "Valid adminEmail is required" }, { status: 400 });
    }

    const pwCheck = validateStrongPassword(adminPassword);
    if (!pwCheck.valid) {
      return NextResponse.json({ error: pwCheck.error }, { status: 400 });
    }

    const requestedTier = typeof planTier === "string" ? planTier.toLowerCase().trim() : "starter";
    if (!ALLOWED_PLAN_TIERS.has(requestedTier)) {
      return NextResponse.json({ error: "Invalid planTier" }, { status: 400 });
    }
    const tierDef = PLAN_CATALOG[normalizePlanTier(requestedTier)];

    const finalMaxUsers =
      typeof maxUsers === "number" && maxUsers >= 1 ? Math.floor(maxUsers) : tierDef.defaultMaxUsers;
    const finalMaxLeads =
      typeof maxLeads === "number" && maxLeads >= 100 ? Math.floor(maxLeads) : tierDef.defaultMaxLeads;
    const finalMaxCatalogItems =
      typeof body.maxCatalogItems === "number" && body.maxCatalogItems >= 1
        ? Math.floor(body.maxCatalogItems)
        : tierDef.defaultMaxCatalogItems;
    const finalStatus =
      typeof subscriptionStatus === "string" && subscriptionStatus.trim()
        ? subscriptionStatus.trim().toLowerCase()
        : requestedTier === "trial"
        ? "trialing"
        : "active";

    let finalExpiresAt: Date | null = null;
    if (subscriptionExpiresAt) {
      const parsed = new Date(subscriptionExpiresAt);
      if (!Number.isNaN(parsed.getTime())) {
        finalExpiresAt = parsed;
      }
    } else if (typeof trialDays === "number" && trialDays > 0) {
      finalExpiresAt = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000);
    } else if (tierDef.defaultTrialDays) {
      finalExpiresAt = new Date(Date.now() + tierDef.defaultTrialDays * 24 * 60 * 60 * 1000);
    }

    return await withClient(async (client) => {
      await client.query("BEGIN");
      try {
        const existingUser = await client.query(
          "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
          [cleanEmail]
        );
        if (existingUser.rows.length > 0) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            { error: "An account with this adminEmail already exists" },
            { status: 409 }
          );
        }

        const passwordHash = await bcrypt.hash(adminPassword, 12);

        const orgRes = await client.query(
          `INSERT INTO organizations (
             name, plan_tier, is_active, subscription_status,
             max_users, max_leads, max_catalog_items, subscription_expires_at,
             support_email, billing_notes, created_at
           )
           VALUES ($1, $2, true, $3, $4, $5, $6, $7, $8, $9, NOW())
           RETURNING id, name, plan_tier as "planTier", is_active as "isActive",
                     subscription_status as "subscriptionStatus", max_users as "maxUsers",
                     max_leads as "maxLeads", max_catalog_items as "maxCatalogItems",
                     subscription_expires_at as "subscriptionExpiresAt",
                     created_at as "createdAt"`,
          [
            orgName.trim(),
            tierDef.tier,
            finalStatus,
            finalMaxUsers,
            finalMaxLeads,
            finalMaxCatalogItems,
            finalExpiresAt,
            typeof supportEmail === "string" && supportEmail.trim() ? supportEmail.trim() : null,
            typeof billingNotes === "string" && billingNotes.trim() ? billingNotes.trim() : null,
          ]
        );
        const org = orgRes.rows[0];

        const adminRes = await client.query(
          `INSERT INTO users (
             tenant_id, full_name, email, password_hash, role,
             is_active, must_change_password, token_version, created_at
           )
           VALUES ($1, $2, $3, $4, 'super_admin', true, true, 1, NOW())
           RETURNING id, full_name as "fullName", email, role`,
          [org.id, adminName.trim(), cleanEmail, passwordHash]
        );

        await client.query("COMMIT");

        const loginUrl = `${getTrustedAppBaseUrl()}/login`;
        const mailResult = await sendWorkspaceWelcomeEmail({
          to: cleanEmail,
          adminName: adminName.trim(),
          orgName: org.name,
          tempPassword: adminPassword,
          planLabel: tierDef.label,
          maxUsers: finalMaxUsers,
          expiresAt: finalExpiresAt ? finalExpiresAt.toISOString() : null,
          loginUrl,
        }).catch(() => ({ success: false, delivered: false }));

        return NextResponse.json(
          {
            tenant: org,
            adminUser: adminRes.rows[0],
            emailDelivered: mailResult.delivered,
          },
          { status: 201 }
        );
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      }
    });
  } catch (error) {
    console.error("[PLATFORM_TENANTS_POST]", error);
    return NextResponse.json({ error: "Failed to provision client workspace" }, { status: 500 });
  }
}
