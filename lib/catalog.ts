import type { PoolClient } from "pg";
import { SERVICE_INTERESTS } from "@/lib/utils";
import { PLAN_CATALOG, normalizePlanTier } from "@/lib/plans";

export interface CatalogItemDTO {
  id: string;
  itemType: "product" | "service";
  category: string;
  subcategory: string | null;
  name: string;
  defaultPrice: number | null;
  isActive: boolean;
  sortOrder: number;
  isDefaultFallback?: boolean;
}

export async function getTenantCatalog(
  client: PoolClient,
  tenantId: string,
  options?: { includeInactive?: boolean; planTier?: string | null }
): Promise<{
  items: CatalogItemDTO[];
  maxCatalogItems: number;
  planTier: string;
  usingDefaultFallback: boolean;
}> {
  const orgRes = await client.query(
    `SELECT COALESCE(plan_tier, 'internal') as "planTier",
            max_catalog_items as "maxCatalogItems"
     FROM organizations WHERE id = $1 LIMIT 1`,
    [tenantId]
  );
  const planTier = orgRes.rows[0]?.planTier || options?.planTier || "starter";
  const tierDef = PLAN_CATALOG[normalizePlanTier(planTier)];
  const maxCatalogItems = Number(orgRes.rows[0]?.maxCatalogItems ?? tierDef.defaultMaxCatalogItems);

  const includeInactive = Boolean(options?.includeInactive);
  const rowsRes = await client.query(
    `SELECT id, item_type as "itemType", category, subcategory, name,
            default_price as "defaultPrice", is_active as "isActive", sort_order as "sortOrder"
     FROM tenant_catalog_items
     WHERE tenant_id = $1 ${includeInactive ? "" : "AND is_active = true"}
     ORDER BY item_type ASC, category ASC, COALESCE(subcategory, '') ASC, sort_order ASC, name ASC`,
    [tenantId]
  );

  if (rowsRes.rows.length > 0) {
    return {
      items: rowsRes.rows.map((r) => ({
        id: r.id,
        itemType: r.itemType === "product" ? "product" : "service",
        category: r.category,
        subcategory: r.subcategory || null,
        name: r.name,
        defaultPrice: r.defaultPrice !== null && r.defaultPrice !== undefined ? Number(r.defaultPrice) : null,
        isActive: Boolean(r.isActive),
        sortOrder: Number(r.sortOrder ?? 0),
      })),
      maxCatalogItems,
      planTier,
      usingDefaultFallback: false,
    };
  }

  // Backward-compatible fallback for internal Textora workspace when no custom catalog items exist yet
  if (planTier === "internal") {
    return {
      items: SERVICE_INTERESTS.map((name, idx) => ({
        id: `default-${idx}`,
        itemType: "service" as const,
        category: "Textora Solutions",
        subcategory: null,
        name,
        defaultPrice: null,
        isActive: true,
        sortOrder: idx,
        isDefaultFallback: true,
      })),
      maxCatalogItems,
      planTier,
      usingDefaultFallback: true,
    };
  }

  return {
    items: [],
    maxCatalogItems,
    planTier,
    usingDefaultFallback: false,
  };
}

export function formatCatalogGroupLabel(item: Pick<CatalogItemDTO, "itemType" | "category" | "subcategory">): string {
  const typeLabel = item.itemType === "product" ? "Product" : "Service";
  return item.subcategory
    ? `${typeLabel} • ${item.category} › ${item.subcategory}`
    : `${typeLabel} • ${item.category}`;
}
