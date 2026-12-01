"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CatalogItemDTO } from "@/lib/catalog";

interface CatalogResponse {
  items: CatalogItemDTO[];
  maxCatalogItems: number;
  planTier: string;
  usedCount: number;
  usingDefaultFallback: boolean;
}

export function useTenantCatalog() {
  const query = useQuery<CatalogResponse>({
    queryKey: ["tenant-catalog"],
    queryFn: async () => {
      const res = await fetch("/api/settings/catalog");
      if (!res.ok) throw new Error("Failed to load catalog");
      return res.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const items = query.data?.items || [];
  const serviceNames = useMemo(() => items.map((i) => i.name), [items]);

  const grouped = useMemo(() => {
    const map = new Map<string, CatalogItemDTO[]>();
    for (const item of items) {
      const typeLabel = item.itemType === "product" ? "Product" : "Service";
      const label = item.subcategory
        ? `${typeLabel} • ${item.category} › ${item.subcategory}`
        : `${typeLabel} • ${item.category}`;
      const existing = map.get(label) || [];
      existing.push(item);
      map.set(label, existing);
    }
    return Array.from(map.entries()).map(([groupLabel, groupItems]) => ({
      groupLabel,
      items: groupItems,
    }));
  }, [items]);

  return {
    items,
    serviceNames,
    grouped,
    maxCatalogItems: query.data?.maxCatalogItems ?? 25,
    usedCount: query.data?.usedCount ?? 0,
    usingDefaultFallback: query.data?.usingDefaultFallback ?? false,
    isLoading: query.isLoading,
  };
}
