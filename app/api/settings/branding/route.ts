import { NextRequest, NextResponse } from "next/server";
import { withClient } from "@/lib/db";
import { requireActiveSession } from "@/lib/auth";
import { isAdmin } from "@/lib/rbac";
import { sanitizeExternalUrl } from "@/lib/security";

export async function GET(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    return await withClient(async (client) => {
      const res = await client.query(
        `SELECT id, name,
                COALESCE(plan_tier, 'internal') as "planTier",
                COALESCE(subscription_status, 'active') as "subscriptionStatus",
                COALESCE(max_users, 25)::int as "maxUsers",
                COALESCE(max_leads, 50000)::int as "maxLeads",
                subscription_expires_at as "subscriptionExpiresAt",
                brand_logo_url as "brandLogoUrl",
                brand_primary_color as "brandPrimaryColor",
                whatsapp_pitch_template as "whatsappPitchTemplate",
                support_email as "supportEmail"
         FROM organizations
         WHERE id = $1
         LIMIT 1`,
        [session.tenantId]
      );
      if (res.rows.length === 0) {
        return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
      }
      return NextResponse.json({ branding: res.rows[0] });
    });
  } catch (error) {
    console.error("[BRANDING_GET]", error);
    return NextResponse.json({ error: "Failed to load workspace branding" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdmin(session.role)) {
    return NextResponse.json(
      { error: "Forbidden: Only Workspace Super Admins can update branding settings." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const {
      name,
      brandLogoUrl,
      brandPrimaryColor,
      whatsappPitchTemplate,
      supportEmail,
    } = body;

    let cleanLogo: string | null | undefined = undefined;
    if (brandLogoUrl !== undefined) {
      if (brandLogoUrl === null || String(brandLogoUrl).trim() === "") {
        cleanLogo = null;
      } else {
        const safe = sanitizeExternalUrl(String(brandLogoUrl).trim(), { allowRelative: true });
        if (!safe) {
          return NextResponse.json({ error: "Invalid brandLogoUrl" }, { status: 400 });
        }
        cleanLogo = safe;
      }
    }

    let cleanColor: string | null | undefined = undefined;
    if (brandPrimaryColor !== undefined) {
      if (brandPrimaryColor === null || String(brandPrimaryColor).trim() === "") {
        cleanColor = null;
      } else {
        const c = String(brandPrimaryColor).trim();
        if (!/^#[0-9a-fA-F]{6}$/.test(c)) {
          return NextResponse.json(
            { error: "Primary color must be a 6-digit hex code (e.g. #10B981)" },
            { status: 400 }
          );
        }
        cleanColor = c;
      }
    }

    let cleanSupportEmail: string | null | undefined = undefined;
    if (supportEmail !== undefined) {
      if (supportEmail === null || String(supportEmail).trim() === "") {
        cleanSupportEmail = null;
      } else {
        const em = String(supportEmail).trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
          return NextResponse.json({ error: "Invalid support email" }, { status: 400 });
        }
        cleanSupportEmail = em;
      }
    }

    return await withClient(async (client) => {
      const existingRes = await client.query(
        `SELECT name, brand_logo_url as "brandLogoUrl", brand_primary_color as "brandPrimaryColor",
                whatsapp_pitch_template as "whatsappPitchTemplate", support_email as "supportEmail"
         FROM organizations WHERE id = $1 LIMIT 1`,
        [session.tenantId]
      );
      if (existingRes.rows.length === 0) {
        return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
      }
      const existing = existingRes.rows[0];

      const nextName =
        typeof name === "string" && name.trim().length >= 2 ? name.trim().slice(0, 255) : existing.name;
      const nextLogo = cleanLogo !== undefined ? cleanLogo : existing.brandLogoUrl;
      const nextColor = cleanColor !== undefined ? cleanColor : existing.brandPrimaryColor;
      const nextPitch =
        whatsappPitchTemplate !== undefined
          ? typeof whatsappPitchTemplate === "string" && whatsappPitchTemplate.trim()
            ? whatsappPitchTemplate.trim().slice(0, 2000)
            : null
          : existing.whatsappPitchTemplate;
      const nextSupportEmail =
        cleanSupportEmail !== undefined ? cleanSupportEmail : existing.supportEmail;

      const updateRes = await client.query(
        `UPDATE organizations
         SET name = $1,
             brand_logo_url = $2,
             brand_primary_color = $3,
             whatsapp_pitch_template = $4,
             support_email = $5
         WHERE id = $6
         RETURNING id, name,
                   COALESCE(plan_tier, 'internal') as "planTier",
                   COALESCE(subscription_status, 'active') as "subscriptionStatus",
                   COALESCE(max_users, 25)::int as "maxUsers",
                   subscription_expires_at as "subscriptionExpiresAt",
                   brand_logo_url as "brandLogoUrl",
                   brand_primary_color as "brandPrimaryColor",
                   whatsapp_pitch_template as "whatsappPitchTemplate",
                   support_email as "supportEmail"`,
        [nextName, nextLogo, nextColor, nextPitch, nextSupportEmail, session.tenantId]
      );

      return NextResponse.json({ branding: updateRes.rows[0] });
    });
  } catch (error) {
    console.error("[BRANDING_PATCH]", error);
    return NextResponse.json({ error: "Failed to update workspace branding" }, { status: 500 });
  }
}
