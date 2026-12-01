import { NextRequest, NextResponse } from "next/server";
import { withClient } from "@/lib/db";
import { requireActiveSession } from "@/lib/auth";
import { isAdmin } from "@/lib/rbac";
import { isValidUuid } from "@/lib/security";
import { getTenantCatalog } from "@/lib/catalog";

const ALLOWED_TYPES = new Set(["product", "service"]);

export async function GET(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const includeInactive = searchParams.get("includeInactive") === "true" && isAdmin(session.role);

  try {
    return await withClient(async (client) => {
      const data = await getTenantCatalog(client, session.tenantId, { includeInactive });
      const activeCount = data.usingDefaultFallback
        ? 0
        : data.items.filter((i) => i.isActive).length;
      return NextResponse.json({
        ...data,
        usedCount: activeCount,
      });
    });
  } catch (error) {
    console.error("[CATALOG_GET]", error);
    return NextResponse.json({ error: "Failed to load catalog" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdmin(session.role)) {
    return NextResponse.json(
      { error: "Forbidden: Only Workspace Super Admins can add products or services." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const itemType = String(body?.itemType || "service").toLowerCase().trim();
    const category = typeof body?.category === "string" ? body.category.trim() : "";
    const subcategory =
      typeof body?.subcategory === "string" && body.subcategory.trim()
        ? body.subcategory.trim().slice(0, 100)
        : null;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const rawPrice = body?.defaultPrice;
    const defaultPrice =
      rawPrice !== undefined && rawPrice !== null && String(rawPrice).trim() !== ""
        ? Number(rawPrice)
        : null;

    if (!ALLOWED_TYPES.has(itemType)) {
      return NextResponse.json({ error: "itemType must be 'product' or 'service'" }, { status: 400 });
    }
    if (!category || category.length > 100) {
      return NextResponse.json({ error: "Category is required (max 100 chars)" }, { status: 400 });
    }
    if (!name || name.length > 150) {
      return NextResponse.json({ error: "Product/Service name is required (max 150 chars)" }, { status: 400 });
    }
    if (defaultPrice !== null && (Number.isNaN(defaultPrice) || defaultPrice < 0)) {
      return NextResponse.json({ error: "defaultPrice must be a non-negative number" }, { status: 400 });
    }

    return await withClient(async (client) => {
      const capCheck = await client.query(
        `SELECT COALESCE(o.max_catalog_items, 25)::int as "maxCatalogItems",
                (SELECT COUNT(*)::int FROM tenant_catalog_items WHERE tenant_id = $1 AND is_active = true) as "activeCount"
         FROM organizations o WHERE o.id = $1 LIMIT 1`,
        [session.tenantId]
      );
      if (capCheck.rows.length > 0) {
        const { maxCatalogItems, activeCount } = capCheck.rows[0];
        if (Number(activeCount) >= Number(maxCatalogItems)) {
          return NextResponse.json(
            {
              error: `Catalog limit reached (${activeCount}/${maxCatalogItems} items). Upgrade your plan or archive unused items.`,
            },
            { status: 403 }
          );
        }
      }

      const insertRes = await client.query(
        `INSERT INTO tenant_catalog_items (
           tenant_id, item_type, category, subcategory, name, default_price, is_active, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, true, NOW(), NOW())
         RETURNING id, item_type as "itemType", category, subcategory, name,
                   default_price as "defaultPrice", is_active as "isActive", sort_order as "sortOrder"`,
        [session.tenantId, itemType, category.slice(0, 100), subcategory, name.slice(0, 150), defaultPrice]
      );

      const row = insertRes.rows[0];
      return NextResponse.json(
        {
          item: {
            ...row,
            defaultPrice: row.defaultPrice !== null ? Number(row.defaultPrice) : null,
          },
        },
        { status: 201 }
      );
    });
  } catch (error) {
    console.error("[CATALOG_POST]", error);
    return NextResponse.json({ error: "Failed to add catalog item" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdmin(session.role)) {
    return NextResponse.json(
      { error: "Forbidden: Only Workspace Super Admins can modify catalog items." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const id = String(body?.id || "").trim();
    if (!isValidUuid(id)) {
      return NextResponse.json({ error: "Invalid catalog item ID" }, { status: 400 });
    }

    return await withClient(async (client) => {
      const existingRes = await client.query(
        `SELECT id, item_type as "itemType", category, subcategory, name,
                default_price as "defaultPrice", is_active as "isActive"
         FROM tenant_catalog_items
         WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
        [id, session.tenantId]
      );
      if (existingRes.rows.length === 0) {
        return NextResponse.json({ error: "Catalog item not found" }, { status: 404 });
      }
      const existing = existingRes.rows[0];

      const nextType =
        body?.itemType !== undefined ? String(body.itemType).toLowerCase().trim() : existing.itemType;
      if (!ALLOWED_TYPES.has(nextType)) {
        return NextResponse.json({ error: "Invalid itemType" }, { status: 400 });
      }
      const nextCategory =
        typeof body?.category === "string" && body.category.trim()
          ? body.category.trim().slice(0, 100)
          : existing.category;
      const nextSubcategory =
        body?.subcategory !== undefined
          ? typeof body.subcategory === "string" && body.subcategory.trim()
            ? body.subcategory.trim().slice(0, 100)
            : null
          : existing.subcategory;
      const nextName =
        typeof body?.name === "string" && body.name.trim()
          ? body.name.trim().slice(0, 150)
          : existing.name;
      const nextActive = typeof body?.isActive === "boolean" ? body.isActive : existing.isActive;
      let nextPrice = existing.defaultPrice;
      if (body?.defaultPrice !== undefined) {
        if (body.defaultPrice === null || String(body.defaultPrice).trim() === "") {
          nextPrice = null;
        } else {
          const parsed = Number(body.defaultPrice);
          if (Number.isNaN(parsed) || parsed < 0) {
            return NextResponse.json({ error: "Invalid defaultPrice" }, { status: 400 });
          }
          nextPrice = parsed;
        }
      }

      const updateRes = await client.query(
        `UPDATE tenant_catalog_items
         SET item_type = $1, category = $2, subcategory = $3, name = $4,
             default_price = $5, is_active = $6, updated_at = NOW()
         WHERE id = $7 AND tenant_id = $8
         RETURNING id, item_type as "itemType", category, subcategory, name,
                   default_price as "defaultPrice", is_active as "isActive", sort_order as "sortOrder"`,
        [nextType, nextCategory, nextSubcategory, nextName, nextPrice, nextActive, id, session.tenantId]
      );
      const row = updateRes.rows[0];
      return NextResponse.json({
        item: {
          ...row,
          defaultPrice: row.defaultPrice !== null ? Number(row.defaultPrice) : null,
        },
      });
    });
  } catch (error) {
    console.error("[CATALOG_PATCH]", error);
    return NextResponse.json({ error: "Failed to update catalog item" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdmin(session.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = String(searchParams.get("id") || "").trim();
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid catalog item ID" }, { status: 400 });
  }

  try {
    return await withClient(async (client) => {
      const delRes = await client.query(
        "DELETE FROM tenant_catalog_items WHERE id = $1 AND tenant_id = $2 RETURNING id",
        [id, session.tenantId]
      );
      if (delRes.rows.length === 0) {
        return NextResponse.json({ error: "Catalog item not found" }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    });
  } catch (error) {
    console.error("[CATALOG_DELETE]", error);
    return NextResponse.json({ error: "Failed to delete catalog item" }, { status: 500 });
  }
}
