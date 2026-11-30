import { NextRequest, NextResponse } from "next/server";
import { withClient } from "@/lib/db";
import { requireActiveSession } from "@/lib/auth";
import { can, isManagerOrAdmin } from "@/lib/rbac";
import {
  findDuplicateLeadGroups,
  mergeDuplicateLeadsForTenant,
} from "@/lib/lead-dedup";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.role, "leads:import") && !isManagerOrAdmin(session.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    return await withClient(async (client) => {
      const summary = await findDuplicateLeadGroups(client, session.tenantId);
      return NextResponse.json(summary);
    });
  } catch (error) {
    console.error("[LEADS DEDUP GET]", error);
    return NextResponse.json(
      { error: "Failed to scan duplicate leads" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.role, "leads:import") && !isManagerOrAdmin(session.role)) {
    return NextResponse.json(
      { error: "Forbidden: Only managers and admins can merge duplicate leads" },
      { status: 403 }
    );
  }

  try {
    return await withClient(async (client) => {
      await client.query("BEGIN");
      try {
        const result = await mergeDuplicateLeadsForTenant(client, session.tenantId);
        await client.query("COMMIT");
        return NextResponse.json(result);
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      }
    });
  } catch (error) {
    console.error("[LEADS DEDUP POST]", error);
    return NextResponse.json(
      { error: "Failed to merge duplicate leads" },
      { status: 500 }
    );
  }
}
