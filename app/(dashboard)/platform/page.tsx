"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Plus,
  Users,
  CheckCircle2,
  Ban,
  ShieldAlert,
  Sparkles,
  Calendar,
  X,
  Eye,
  Mail,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/layout/SessionProvider";
import { PLAN_CATALOG, PlanTier } from "@/lib/plans";

interface TenantRecord {
  id: string;
  name: string;
  subdomain: string | null;
  planTier: string;
  isActive: boolean;
  subscriptionStatus: string;
  maxUsers: number;
  maxLeads: number;
  subscriptionExpiresAt: string | null;
  brandLogoUrl?: string | null;
  brandPrimaryColor?: string | null;
  supportEmail?: string | null;
  billingNotes: string | null;
  createdAt: string;
  activeUsersCount: number;
  leadsCount: number;
  dealsCount: number;
  callsCount?: number;
  primaryAdminEmail?: string | null;
}

interface TenantUserItem {
  id: string;
  fullName: string;
  email: string;
  role: string;
  phoneNumber: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

function generateStrongPassword(length = 14): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*";
  const all = upper + lower + digits + symbols;
  const arr = new Uint32Array(length);
  crypto.getRandomValues(arr);
  const chars = [
    upper[arr[0] % upper.length],
    lower[arr[1] % lower.length],
    digits[arr[2] % digits.length],
    symbols[arr[3] % symbols.length],
  ];
  for (let i = 4; i < length; i++) {
    chars.push(all[arr[i] % all.length]);
  }
  return chars.join("");
}

export default function PlatformAdminPage() {
  const { isPlatformOwner } = useSession();
  const queryClient = useQueryClient();

  const [showCreate, setShowCreate] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [planTier, setPlanTier] = useState<PlanTier>("starter");
  const [maxUsers, setMaxUsers] = useState<number>(10);
  const [trialDays, setTrialDays] = useState<number>(14);
  const [billingNotes, setBillingNotes] = useState("");

  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [editPlanTier, setEditPlanTier] = useState<string>("starter");
  const [editStatus, setEditStatus] = useState<string>("active");
  const [editMaxUsers, setEditMaxUsers] = useState<number>(10);
  const [editExpiresAt, setEditExpiresAt] = useState<string>("");
  const [editNotes, setEditNotes] = useState<string>("");
  const [deleteTarget, setDeleteTarget] = useState<TenantRecord | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  const { data, isLoading } = useQuery<{ tenants: TenantRecord[] }>({
    queryKey: ["platform-tenants"],
    queryFn: async () => {
      const res = await fetch("/api/platform/tenants");
      if (!res.ok) throw new Error("Failed to fetch workspaces");
      return res.json();
    },
    enabled: Boolean(isPlatformOwner),
  });

  const { data: detailData, isLoading: detailLoading } = useQuery<{
    tenant: TenantRecord;
    users: TenantUserItem[];
  }>({
    queryKey: ["platform-tenant-detail", selectedTenantId],
    queryFn: async () => {
      const res = await fetch(`/api/platform/tenants/${selectedTenantId}`);
      if (!res.ok) throw new Error("Failed to load workspace details");
      return res.json();
    },
    enabled: Boolean(selectedTenantId),
  });

  useEffect(() => {
    if (detailData?.tenant) {
      const t = detailData.tenant;
      setEditPlanTier(t.planTier || "starter");
      setEditStatus(t.subscriptionStatus || "active");
      setEditMaxUsers(t.maxUsers || 10);
      setEditExpiresAt(
        t.subscriptionExpiresAt ? new Date(t.subscriptionExpiresAt).toISOString().slice(0, 10) : ""
      );
      setEditNotes(t.billingNotes || "");
    }
  }, [detailData]);

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/platform/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgName,
          adminName,
          adminEmail,
          adminPassword,
          planTier,
          maxUsers,
          trialDays: planTier === "trial" ? trialDays : undefined,
          billingNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to provision workspace");
      return json;
    },
    onSuccess: (res) => {
      toast.success(
        res.emailDelivered
          ? `Provisioned ${res.tenant.name} — Welcome email sent!`
          : `Provisioned ${res.tenant.name} (SMTP disabled — share credentials manually)`
      );
      queryClient.invalidateQueries({ queryKey: ["platform-tenants"] });
      setShowCreate(false);
      setOrgName("");
      setAdminName("");
      setAdminEmail("");
      setAdminPassword("");
      setBillingNotes("");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const updateTenantMutation = useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: Record<string, unknown>;
    }) => {
      const res = await fetch(`/api/platform/tenants/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Update failed");
      return json;
    },
    onSuccess: () => {
      toast.success("Workspace updated");
      queryClient.invalidateQueries({ queryKey: ["platform-tenants"] });
      if (selectedTenantId) {
        queryClient.invalidateQueries({ queryKey: ["platform-tenant-detail", selectedTenantId] });
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteTenantMutation = useMutation({
    mutationFn: async ({ id, confirmName }: { id: string; confirmName: string }) => {
      const res = await fetch(`/api/platform/tenants/${id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmName }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Delete failed");
      return json;
    },
    onSuccess: (res) => {
      toast.success(`Deleted workspace "${res.deletedName}"`);
      setDeleteTarget(null);
      setDeleteConfirmText("");
      setSelectedTenantId(null);
      queryClient.invalidateQueries({ queryKey: ["platform-tenants"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!isPlatformOwner) {
    return (
      <div className="max-w-xl mx-auto mt-12 p-8 bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto" />
        <h2 className="text-lg font-bold text-[var(--text-primary)]">Platform Owner Access Required</h2>
        <p className="text-sm text-[var(--text-muted)]">
          Add your email to <code className="bg-[var(--bg-surface-2)] px-1.5 py-0.5 rounded">PLATFORM_OWNER_EMAILS</code>{" "}
          in environment variables to manage commercial client workspaces.
        </p>
      </div>
    );
  }

  const tenants = data?.tenants || [];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <Building2 className="w-6 h-6 text-[var(--accent)]" />
            Platform Admin Console
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            Provision new Textora Engage client workspaces, set seat caps, and manage manual subscriptions.
          </p>
        </div>

        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold shadow-xs transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Provision Client Workspace
        </button>
      </div>

      <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-[var(--text-muted)]">Loading client workspaces...</div>
        ) : tenants.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-muted)]">No workspaces provisioned yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--bg-surface-2)] border-b border-[var(--border-hairline)] text-xs uppercase text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Workspace</th>
                  <th className="px-4 py-3 font-semibold">Plan & Status</th>
                  <th className="px-4 py-3 font-semibold">Seats</th>
                  <th className="px-4 py-3 font-semibold">Usage</th>
                  <th className="px-4 py-3 font-semibold">Expires</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {tenants.map((t) => (
                  <tr key={t.id} className="hover:bg-[var(--bg-surface-2)]">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setSelectedTenantId(t.id)}
                        className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] text-left cursor-pointer"
                      >
                        {t.name}
                      </button>
                      <div className="text-xs text-[var(--text-muted)]">{t.primaryAdminEmail || "No admin email"}</div>
                      {t.billingNotes && (
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{t.billingNotes}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-2)] text-[var(--text-secondary)] text-xs font-semibold uppercase">
                          {t.planTier}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                            t.isActive && t.subscriptionStatus !== "suspended" && t.subscriptionStatus !== "expired"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {t.isActive ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                          {t.isActive ? t.subscriptionStatus : "suspended"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-[var(--text-secondary)] font-medium">
                        <Users className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                        {t.activeUsersCount} / {t.maxUsers}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      <div>{t.leadsCount.toLocaleString()} leads</div>
                      <div>{t.dealsCount.toLocaleString()} deals</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {t.subscriptionExpiresAt ? (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                          {new Date(t.subscriptionExpiresAt).toLocaleDateString()}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">No expiry</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => setSelectedTenantId(t.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Details
                      </button>
                      <button
                        onClick={() =>
                          updateTenantMutation.mutate({
                            id: t.id,
                            payload: {
                              isActive: !t.isActive,
                              subscriptionStatus: !t.isActive ? "active" : "suspended",
                            },
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                          t.isActive
                            ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                            : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                        }`}
                      >
                        {t.isActive ? "Suspend" : "Activate"}
                      </button>
                      <button
                        onClick={() =>
                          updateTenantMutation.mutate({
                            id: t.id,
                            payload: { maxUsers: t.maxUsers + 5 },
                          })
                        }
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] cursor-pointer"
                      >
                        +5 Seats
                      </button>
                      {t.planTier !== "internal" && (
                        <button
                          onClick={() => {
                            setDeleteTarget(t);
                            setDeleteConfirmText("");
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                          title="Delete Workspace"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Client Details & Plan Editor Modal */}
      {selectedTenantId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">
                  {detailData?.tenant?.name || "Client Workspace Details"}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  ID: {selectedTenantId}
                </p>
              </div>
              <button
                onClick={() => setSelectedTenantId(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading || !detailData?.tenant ? (
              <div className="py-8 text-center text-sm text-[var(--text-muted)]">Loading client details...</div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-3 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-hairline)]">
                    <div className="text-xs text-[var(--text-muted)]">Active Seats</div>
                    <div className="text-lg font-bold text-[var(--text-primary)]">
                      {detailData.tenant.activeUsersCount} / {detailData.tenant.maxUsers}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-hairline)]">
                    <div className="text-xs text-[var(--text-muted)]">Leads</div>
                    <div className="text-lg font-bold text-[var(--text-primary)]">
                      {detailData.tenant.leadsCount.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-hairline)]">
                    <div className="text-xs text-[var(--text-muted)]">Deals</div>
                    <div className="text-lg font-bold text-[var(--text-primary)]">
                      {detailData.tenant.dealsCount.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-hairline)]">
                    <div className="text-xs text-[var(--text-muted)]">Calls Logged</div>
                    <div className="text-lg font-bold text-[var(--text-primary)]">
                      {(detailData.tenant.callsCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                </div>

                {(detailData.tenant.brandPrimaryColor || detailData.tenant.supportEmail) && (
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)] bg-[var(--bg-surface-2)] px-3.5 py-2.5 rounded-xl">
                    {detailData.tenant.brandPrimaryColor && (
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-slate-300"
                          style={{ backgroundColor: detailData.tenant.brandPrimaryColor }}
                        />
                        Accent: <code>{detailData.tenant.brandPrimaryColor}</code>
                      </div>
                    )}
                    {detailData.tenant.supportEmail && (
                      <div>Support: {detailData.tenant.supportEmail}</div>
                    )}
                  </div>
                )}

                <div className="space-y-3 border border-[var(--border-hairline)] rounded-xl p-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Subscription &amp; Limits
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div>
                      <label className="block font-medium text-[var(--text-secondary)] mb-1">Plan Tier</label>
                      <select
                        value={editPlanTier}
                        onChange={(e) => setEditPlanTier(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-[var(--bg-surface-1)]"
                      >
                        {Object.values(PLAN_CATALOG).map((p) => (
                          <option key={p.tier} value={p.tier}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-[var(--text-secondary)] mb-1">Status</label>
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-[var(--bg-surface-1)]"
                      >
                        <option value="active">active</option>
                        <option value="trialing">trialing</option>
                        <option value="past_due">past_due</option>
                        <option value="suspended">suspended</option>
                        <option value="expired">expired</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-[var(--text-secondary)] mb-1">Seat Cap</label>
                      <input
                        type="number"
                        min={1}
                        value={editMaxUsers}
                        onChange={(e) => setEditMaxUsers(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[var(--text-secondary)] mb-1">Expires On</label>
                      <input
                        type="date"
                        value={editExpiresAt}
                        onChange={(e) => setEditExpiresAt(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-[var(--text-secondary)] text-sm mb-1">Billing / Invoice Notes</label>
                    <input
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      onClick={() =>
                        updateTenantMutation.mutate({
                          id: selectedTenantId,
                          payload: {
                            planTier: editPlanTier,
                            subscriptionStatus: editStatus,
                            isActive: editStatus !== "suspended" && editStatus !== "expired",
                            maxUsers: editMaxUsers,
                            subscriptionExpiresAt: editExpiresAt || null,
                            billingNotes: editNotes,
                          },
                        })
                      }
                      disabled={updateTenantMutation.isPending}
                      className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer"
                    >
                      Save Subscription Changes
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Workspace Users ({detailData.users.length})
                  </div>
                  <div className="border border-[var(--border-hairline)] rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--bg-surface-2)] border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                        <tr>
                          <th className="px-3 py-2">Name</th>
                          <th className="px-3 py-2">Email</th>
                          <th className="px-3 py-2">Role</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Last Login</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {detailData.users.map((u) => (
                          <tr key={u.id}>
                            <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{u.fullName}</td>
                            <td className="px-3 py-2 text-[var(--text-secondary)]">{u.email}</td>
                            <td className="px-3 py-2 uppercase text-[var(--text-muted)]">{u.role}</td>
                            <td className="px-3 py-2">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                                  u.isActive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                                }`}
                              >
                                {u.isActive ? "active" : "blocked"}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-[var(--text-muted)]">
                              {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : "Never"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-rose-200 max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-rose-700 flex items-center gap-2">
                <Trash2 className="w-5 h-5" /> Delete Client Workspace
              </h2>
              <button
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              This will permanently delete <strong>{deleteTarget.name}</strong> and all of its users,
              leads, call logs, deals, and payments. This action cannot be undone.
            </p>
            <div className="text-sm">
              <label className="block font-medium text-[var(--text-secondary)] mb-1">
                Type <strong>{deleteTarget.name}</strong> to confirm:
              </label>
              <input
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={deleteTarget.name}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                onClick={() =>
                  deleteTenantMutation.mutate({
                    id: deleteTarget.id,
                    confirmName: deleteConfirmText.trim(),
                  })
                }
                disabled={
                  deleteTenantMutation.isPending ||
                  deleteConfirmText.trim() !== deleteTarget.name.trim()
                }
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-40 cursor-pointer"
              >
                {deleteTenantMutation.isPending ? "Deleting..." : "Permanently Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface-1)] rounded-2xl border border-[var(--border-hairline)] max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">Provision Client Workspace</h2>
              <button onClick={() => setShowCreate(false)} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block font-medium text-[var(--text-secondary)] mb-1">Client Company Name</label>
                <input
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Acme Logistics Pvt Ltd"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Admin Full Name</label>
                  <input
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Rajesh Sharma"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Admin Work Email</label>
                  <input
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@acmelogistics.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-[var(--text-secondary)]">Temporary Password (12+ chars)</label>
                  <button
                    type="button"
                    onClick={() => setAdminPassword(generateStrongPassword())}
                    className="text-xs text-[var(--accent)] hover:text-[var(--accent-hover)] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" /> Generate
                  </button>
                </div>
                <input
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="StrongTempPass@2026"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Plan Tier</label>
                  <select
                    value={planTier}
                    onChange={(e) => {
                      const tier = e.target.value as PlanTier;
                      setPlanTier(tier);
                      setMaxUsers(PLAN_CATALOG[tier].defaultMaxUsers);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-[var(--bg-surface-1)]"
                  >
                    {Object.values(PLAN_CATALOG)
                      .filter((p) => p.tier !== "internal")
                      .map((p) => (
                        <option key={p.tier} value={p.tier}>
                          {p.label}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Seat Cap (Users)</label>
                  <input
                    type="number"
                    min={1}
                    value={maxUsers}
                    onChange={(e) => setMaxUsers(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>
              {planTier === "trial" && (
                <div>
                  <label className="block font-medium text-[var(--text-secondary)] mb-1">Trial Duration (Days)</label>
                  <input
                    type="number"
                    min={1}
                    value={trialDays}
                    onChange={(e) => setTrialDays(Math.max(1, Number(e.target.value) || 14))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              )}
              <div>
                <label className="block font-medium text-[var(--text-secondary)] mb-1">Billing / Invoice Notes</label>
                <input
                  value={billingNotes}
                  onChange={(e) => setBillingNotes(e.target.value)}
                  placeholder="Invoice #INV-2026-01 — Paid 1 year"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] bg-[var(--bg-surface-2)] px-3 py-2 rounded-xl">
                <Mail className="w-4 h-4 text-[var(--accent)] shrink-0" />
                A welcome email with login URL, credentials, and plan details will be sent automatically to the Admin Work Email.
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                onClick={() => createMutation.mutate()}
                disabled={createMutation.isPending}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {createMutation.isPending ? "Provisioning..." : "Create Workspace"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
