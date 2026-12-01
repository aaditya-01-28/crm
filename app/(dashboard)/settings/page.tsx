"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Palette, ShieldCheck, MessageSquareText, Save, Building, Package, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useIsAdmin } from "@/components/layout/SessionProvider";
import type { CatalogItemDTO } from "@/lib/catalog";

interface BrandingData {
  id: string;
  name: string;
  planTier: string;
  subscriptionStatus: string;
  maxUsers: number;
  maxLeads: number;
  subscriptionExpiresAt: string | null;
  brandLogoUrl: string | null;
  brandPrimaryColor: string | null;
  whatsappPitchTemplate: string | null;
  supportEmail: string | null;
}

export default function WorkspaceSettingsPage() {
  const isAdminUser = useIsAdmin();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<{ branding: BrandingData }>({
    queryKey: ["workspace-branding"],
    queryFn: async () => {
      const res = await fetch("/api/settings/branding");
      if (!res.ok) throw new Error("Failed to load workspace settings");
      return res.json();
    },
    enabled: isAdminUser,
  });

  const [name, setName] = useState("");
  const [brandLogoUrl, setBrandLogoUrl] = useState("");
  const [brandPrimaryColor, setBrandPrimaryColor] = useState("#10B981");
  const [supportEmail, setSupportEmail] = useState("");
  const [whatsappPitchTemplate, setWhatsappPitchTemplate] = useState("");

  const [itemType, setItemType] = useState<"service" | "product">("service");
  const [itemCategory, setItemCategory] = useState("");
  const [itemSubcategory, setItemSubcategory] = useState("");
  const [itemName, setItemName] = useState("");
  const [itemPrice, setItemPrice] = useState("");

  const { data: catalogData, isLoading: catalogLoading } = useQuery<{
    items: CatalogItemDTO[];
    maxCatalogItems: number;
    usedCount: number;
    usingDefaultFallback: boolean;
  }>({
    queryKey: ["tenant-catalog", "admin"],
    queryFn: async () => {
      const res = await fetch("/api/settings/catalog?includeInactive=true");
      if (!res.ok) throw new Error("Failed to load catalog");
      return res.json();
    },
    enabled: isAdminUser,
  });

  const addCatalogMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/settings/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemType,
          category: itemCategory,
          subcategory: itemSubcategory.trim() || null,
          name: itemName,
          defaultPrice: itemPrice.trim() ? Number(itemPrice) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add item");
      return json;
    },
    onSuccess: () => {
      toast.success("Added to workspace catalog!");
      setItemName("");
      setItemPrice("");
      queryClient.invalidateQueries({ queryKey: ["tenant-catalog"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleCatalogMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      const res = await fetch("/api/settings/catalog", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isActive }),
      });
      if (!res.ok) throw new Error("Failed to update item");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tenant-catalog"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteCatalogMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/settings/catalog?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete item");
      return res.json();
    },
    onSuccess: () => {
      toast.success("Removed catalog item");
      queryClient.invalidateQueries({ queryKey: ["tenant-catalog"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  useEffect(() => {
    if (data?.branding) {
      setName(data.branding.name || "");
      setBrandLogoUrl(data.branding.brandLogoUrl || "");
      setBrandPrimaryColor(data.branding.brandPrimaryColor || "#10B981");
      setSupportEmail(data.branding.supportEmail || "");
      setWhatsappPitchTemplate(data.branding.whatsappPitchTemplate || "");
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/settings/branding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          brandLogoUrl: brandLogoUrl.trim() || null,
          brandPrimaryColor: brandPrimaryColor.trim() || null,
          supportEmail: supportEmail.trim() || null,
          whatsappPitchTemplate: whatsappPitchTemplate.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save settings");
      return json;
    },
    onSuccess: () => {
      toast.success("Workspace branding updated!");
      queryClient.invalidateQueries({ queryKey: ["workspace-branding"] });
      router.refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!isAdminUser) {
    return (
      <div className="max-w-lg mx-auto mt-12 p-8 bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] text-center">
        <p className="text-sm font-semibold text-[var(--text-secondary)]">
          Only Workspace Super Admins can modify branding &amp; subscription settings.
        </p>
      </div>
    );
  }

  const b = data?.branding;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
          <Building className="w-6 h-6 text-[var(--accent)]" />
          Workspace Branding &amp; Plan
        </h1>
        <p className="text-sm text-[var(--text-muted)] mt-0.5">
          Customize your company identity, WhatsApp pitch template, and review active seat limits.
        </p>
      </div>

      {isLoading ? (
        <div className="p-8 bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] text-sm text-[var(--text-muted)]">
          Loading workspace settings...
        </div>
      ) : (
        <>
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider font-semibold text-[var(--text-muted)]">
                  Subscription Plan
                </div>
                <div className="text-base font-bold text-[var(--text-primary)] capitalize">
                  {b?.planTier || "internal"} ({b?.subscriptionStatus || "active"})
                </div>
              </div>
            </div>
            <div className="text-sm text-[var(--text-secondary)] space-y-0.5 text-right">
              <div>
                Seat Cap: <span className="font-bold text-[var(--text-primary)]">{b?.maxUsers ?? 25} users</span>
              </div>
              {b?.subscriptionExpiresAt && (
                <div className="text-xs text-[var(--text-muted)]">
                  Renews / Expires: {new Date(b.subscriptionExpiresAt).toLocaleDateString()}
                </div>
              )}
            </div>
          </div>

          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] p-6 space-y-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)] border-b border-[var(--border-hairline)] pb-3">
              <Palette className="w-4 h-4 text-[var(--accent)]" />
              Brand Identity
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block font-medium text-[var(--text-secondary)] mb-1">Workspace / Company Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--text-secondary)] mb-1">Support Email</label>
                <input
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  placeholder="support@yourcompany.com"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--text-secondary)] mb-1">Custom Logo URL (HTTPS)</label>
                <input
                  value={brandLogoUrl}
                  onChange={(e) => setBrandLogoUrl(e.target.value)}
                  placeholder="https://cdn.yourcompany.com/logo.png"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--text-secondary)] mb-1">Accent Color (Hex)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={brandPrimaryColor}
                    onChange={(e) => setBrandPrimaryColor(e.target.value)}
                    className="h-9 w-12 rounded border border-slate-300 cursor-pointer"
                  />
                  <input
                    value={brandPrimaryColor}
                    onChange={(e) => setBrandPrimaryColor(e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-xl font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)] mb-2">
                <MessageSquareText className="w-4 h-4 text-[var(--accent)]" />
                Default WhatsApp Pitch Template (Mobile Dialer &amp; Web)
              </div>
              <p className="text-xs text-[var(--text-muted)] mb-2">
                Placeholders supported: <code>{"{{contactName}}"}</code>, <code>{"{{repName}}"}</code>,{" "}
                <code>{"{{repEmail}}"}</code>, <code>{"{{repPhone}}"}</code>, <code>{"{{companyName}}"}</code>.
              </p>
              <textarea
                rows={6}
                value={whatsappPitchTemplate}
                onChange={(e) => setWhatsappPitchTemplate(e.target.value)}
                placeholder="Hello {{contactName}}, this is {{repName}} from {{companyName}}..."
                className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm font-sans"
              />
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saveMutation.isPending ? "Saving..." : "Save Branding Settings"}
              </button>
            </div>
          </div>

          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Package className="w-4 h-4 text-[var(--accent)]" />
                Products &amp; Services Catalog (Syncs to Web &amp; Mobile APK)
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">
                {catalogData?.usedCount ?? 0} / {catalogData?.maxCatalogItems ?? 25} plan items used
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Type</label>
                <select
                  value={itemType}
                  onChange={(e) => setItemType(e.target.value as "service" | "product")}
                  className="w-full px-3 py-2 border border-[var(--border-hairline)] bg-[var(--bg-surface-1)] rounded-xl"
                >
                  <option value="service">Service</option>
                  <option value="product">Product</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Category *</label>
                <input
                  value={itemCategory}
                  onChange={(e) => setItemCategory(e.target.value)}
                  placeholder="e.g. Software / Real Estate"
                  className="w-full px-3 py-2 border border-[var(--border-hairline)] bg-[var(--bg-surface-1)] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Subcategory</label>
                <input
                  value={itemSubcategory}
                  onChange={(e) => setItemSubcategory(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 border border-[var(--border-hairline)] bg-[var(--bg-surface-1)] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Name *</label>
                <input
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. CRM Pro Annual"
                  className="w-full px-3 py-2 border border-[var(--border-hairline)] bg-[var(--bg-surface-1)] rounded-xl"
                />
              </div>
              <div className="flex flex-col justify-end">
                <button
                  type="button"
                  onClick={() => addCatalogMutation.mutate()}
                  disabled={addCatalogMutation.isPending || !itemCategory.trim() || !itemName.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add
                </button>
              </div>
            </div>

            {catalogLoading ? (
              <div className="text-xs text-[var(--text-muted)]">Loading catalog...</div>
            ) : !catalogData?.items || catalogData.items.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] italic py-2">
                No products or services added yet. Add your first item above so your team can select it in Leads, Pipeline, and Android Dialer.
              </div>
            ) : (
              <div className="border border-[var(--border-hairline)] rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-surface-2)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Subcategory</th>
                      <th className="px-3 py-2">Item Name</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {catalogData.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2 uppercase font-semibold text-[var(--text-secondary)]">
                          {item.itemType}
                        </td>
                        <td className="px-3 py-2">{item.category}</td>
                        <td className="px-3 py-2 text-[var(--text-muted)]">{item.subcategory || "—"}</td>
                        <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{item.name}</td>
                        <td className="px-3 py-2 text-right space-x-2">
                          {item.isDefaultFallback ? (
                            <span className="text-[11px] text-[var(--text-muted)]">Default</span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleCatalogMutation.mutate({ id: item.id, isActive: !item.isActive })
                                }
                                className="px-2 py-0.5 rounded border border-[var(--border-hairline)] text-[11px] cursor-pointer"
                              >
                                {item.isActive ? "Active" : "Archived"}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCatalogMutation.mutate(item.id)}
                                className="text-rose-600 hover:text-rose-700 inline-flex items-center p-1 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
