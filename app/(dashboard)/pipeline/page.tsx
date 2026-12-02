"use client";

import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  DragDropContext,
  Droppable,
  Draggable,
  type DropResult,
} from "@hello-pangea/dnd";
import {
  KanbanSquare,
  Plus,
  RefreshCw,
  Trophy,
  XCircle,
  Trash2,
  Calendar,
  Briefcase,
  User,
  Search,
  X,
  Filter,
  AlertCircle,
} from "lucide-react";
import { formatCurrency, getISTDateRange, getDealDisplayAmount, getDealEffectiveDate } from "@/lib/utils";
import { useTenantCatalog } from "@/lib/use-tenant-catalog";
import { DealCard } from "@/components/pipeline/DealCard";
import { DealModal } from "@/components/pipeline/DealModal";
import { PaymentModal } from "@/components/payments/PaymentModal";
import { useIsManagerOrAdmin, useSession } from "@/components/layout/SessionProvider";
import { toast } from "sonner";

const COLUMNS = [
  {
    id: "demo_scheduled",
    label: "Demo Scheduled",
    badgeColor: "bg-[var(--bg-surface-2)] text-[var(--text-secondary)]",
    headerBg: "bg-[var(--bg-surface-2)] border-[var(--border-hairline)]",
    headerAccent: "border-slate-400",
  },
  {
    id: "demo_done",
    label: "Demo Done",
    badgeColor: "bg-sky-100 text-sky-800",
    headerBg: "bg-sky-50/70 border-sky-200",
    headerAccent: "border-sky-400",
  },
  {
    id: "quote_sent",
    label: "Quote Sent",
    badgeColor: "bg-amber-100 text-amber-800",
    headerBg: "bg-amber-50/70 border-amber-200",
    headerAccent: "border-amber-400",
  },
  {
    id: "payment_pending",
    label: "Payment Pending",
    badgeColor: "bg-orange-100 text-orange-800",
    headerBg: "bg-orange-50/70 border-orange-200",
    headerAccent: "border-orange-400",
  },
  {
    id: "closed_won",
    label: "Closed Won",
    badgeColor: "bg-emerald-100 text-emerald-800",
    headerBg: "bg-emerald-50/70 border-emerald-200",
    headerAccent: "border-[var(--accent)]",
  },
  {
    id: "closed_lost",
    label: "Closed Lost",
    badgeColor: "bg-rose-100 text-rose-800",
    headerBg: "bg-rose-50/70 border-rose-200",
    headerAccent: "border-rose-400",
  },
] as const;

type Stage = (typeof COLUMNS)[number]["id"];

interface Deal {
  id: string;
  stage: string;
  serviceType: string;
  quantity: number;
  quotedPrice: string;
  expectedClosingDate: string | null;
  closingNotes: string | null;
  leadId: string;
  repId?: string | null;
  lead: {
    phoneNumber: string;
    contactName: string | null;
    companyName: string | null;
    businessVertical?: string | null;
    customMetadata?: {
      address?: string;
      [key: string]: any;
    } | null;
  };
  rep?: { fullName: string; email?: string } | null;
  payment?: {
    id: string;
    userType: string;
    panelUserId: string;
    creditsToAdd: number;
    originalAmount: string;
    taxAmount: string;
    tdsAmount: string;
    finalAmount: string;
    paymentMode: string;
    gstin?: string | null;
    screenshotUrl?: string | null;
    opsApprovalStatus?: string;
    createdAt?: string;
  } | null;
  demoTask?: {
    scheduledTime?: string | null;
    meetingLink?: string | null;
    notes?: string | null;
    status?: string | null;
    completedAt?: string | null;
  } | null;
  followupTask?: {
    scheduledTime?: string | null;
    notes?: string | null;
  } | null;
  createdAt?: string;
  updatedAt?: string;
  closedAt?: string | null;
  demoDoneAt?: string | null;
  splits?: Array<{
    repId: string;
    repName?: string;
    percentage: number;
    isPrimary: boolean;
    status: string;
  }>;
}

async function fetchDeals(repId?: string): Promise<{ deals: Deal[] }> {
  const url = repId && repId !== "all" ? `/api/deals?repId=${encodeURIComponent(repId)}` : "/api/deals";
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    let errMsg = `Failed to fetch deals (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.error) errMsg += `: ${errJson.error}`;
    } catch {
      try {
        const text = await res.text();
        if (text) errMsg += `: ${text}`;
      } catch {}
    }
    throw new Error(errMsg);
  }
  return res.json();
}

export default function PipelinePage() {
  const queryClient = useQueryClient();
  const canManageDeals = useIsManagerOrAdmin();
  const { userId: currentUserId } = useSession();
  const [showDealModal, setShowDealModal] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [paymentDeal, setPaymentDeal] = useState<Deal | null>(null);
  const [dealToDelete, setDealToDelete] = useState<Deal | null>(null);

  // Filter States: Pipeline Type (Service Interest), Date, Rep, and Search
  const [serviceFilter, setServiceFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("all");
  const [customStartDate, setCustomStartDate] = useState<string>("");
  const [customEndDate, setCustomEndDate] = useState<string>("");
  const [repFilter, setRepFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Fetch Team members for Manager & Admin rep filter
  const { data: teamData } = useQuery({
    queryKey: ["team-list"],
    queryFn: async () => {
      const res = await fetch("/api/team");
      if (!res.ok) return { users: [] };
      return res.json();
    },
    enabled: canManageDeals,
  });

  const { data, isLoading, isError, error, isRefetching, refetch } = useQuery({
    queryKey: ["deals", repFilter],
    queryFn: () => fetchDeals(repFilter),
    retry: 2,
    staleTime: 5000,
  });

  const deleteMutation = useMutation({
    mutationFn: async (dealId: string) => {
      const res = await fetch(`/api/deals/${dealId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete deal");
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["deals"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      toast.success("Deal deleted from pipeline ✅");
      setDealToDelete(null);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete deal");
    },
  });

  const stageMutation = useMutation({
    mutationFn: async ({ dealId, stage }: { dealId: string; stage: string }) => {
      const res = await fetch(`/api/deals/${dealId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage }),
      });
      if (!res.ok) throw new Error("Failed to update stage");
      return res.json();
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["deals"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      
      if (variables.stage === "closed_won") {
        toast.success("Deal moved to Closed Won");
      } else if (variables.stage === "closed_lost") {
        toast.info("Deal moved to Closed Lost");
      } else {
        toast.success("Deal stage updated");
      }

      if (data.triggerPaymentModal && data.deal) {
        setPaymentDeal(data.deal);
      }
    },
    onError: () => toast.error("Failed to move deal"),
  });

  function onDragEnd(result: DropResult) {
    if (!result.destination) return;
    const { draggableId, destination, source } = result;
    if (
      destination.droppableId === source.droppableId &&
      destination.index === source.index
    ) {
      return;
    }
    const newStage = destination.droppableId as Stage;
    stageMutation.mutate({ dealId: draggableId, stage: newStage });
  }

  const deals = data?.deals || [];
  const { serviceNames: catalogServices } = useTenantCatalog();

  // All distinct service options: workspace catalog + custom services from active deals
  const allServiceOptions = useMemo(() => {
    const set = new Set<string>(catalogServices);
    deals.forEach((d) => {
      if (d.serviceType) {
        d.serviceType
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((s) => set.add(s));
      }
    });
    return Array.from(set);
  }, [deals, catalogServices]);

  // All distinct Rep options for Manager / Admin filtering
  const repOptions = useMemo(() => {
    const list: Array<{ id: string; name: string }> = [];
    if (teamData?.users && Array.isArray(teamData.users)) {
      teamData.users.forEach((u: any) => {
        const roleLabel = u.role === "sales_rep" ? "Rep" : u.role === "sales_manager" ? "Manager" : "Admin";
        list.push({
          id: u.id,
          name: `${u.fullName} (${roleLabel})`,
        });
      });
    }
    deals.forEach((d) => {
      const id = d.repId || d.rep?.fullName;
      if (id && d.rep?.fullName && !list.some((r) => r.id === id || r.name.startsWith(d.rep!.fullName))) {
        list.push({ id, name: d.rep.fullName });
      }
    });
    return list;
  }, [teamData, deals]);

  // Active filters count
  const activeFiltersCount =
    (dateFilter !== "all" ? 1 : 0) +
    (serviceFilter !== "all" ? 1 : 0) +
    (repFilter !== "all" ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  function resetFilters() {
    setDateFilter("all");
    setCustomStartDate("");
    setCustomEndDate("");
    setServiceFilter("all");
    setRepFilter("all");
    setSearchQuery("");
  }

  // Filtered Deals based on active Date, Pipeline Type, Rep, and Search filters
  const filteredDeals = useMemo(() => {
    return deals.filter((deal) => {
      // 1. Pipeline Type (Service Interest) filter
      if (serviceFilter !== "all") {
        const dealServices = deal.serviceType
          ? deal.serviceType.split(",").map((s) => s.trim().toLowerCase())
          : [];
        if (!dealServices.includes(serviceFilter.toLowerCase())) {
          return false;
        }
      }

      // 2. Representative filter (manager & admin) - include approved split partners
      if (repFilter !== "all") {
        const splits = deal.splits || [];
        const hasApprovedSplits =
          splits.length >= 2 && splits.some((s) => s.status === "approved");
        const matchesApprovedSplit = splits.some(
          (s) => s.status === "approved" && (s.repId === repFilter || s.repName === repFilter)
        );
        const matchesOwner =
          !hasApprovedSplits &&
          (deal.repId === repFilter || deal.rep?.fullName === repFilter);
        if (!matchesApprovedSplit && !matchesOwner) {
          return false;
        }
      }

      // 3. Search query filter
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const companyMatch = deal.lead?.companyName?.toLowerCase().includes(query);
        const contactMatch = deal.lead?.contactName?.toLowerCase().includes(query);
        const phoneMatch = deal.lead?.phoneNumber?.toLowerCase().includes(query);
        const serviceMatch = deal.serviceType?.toLowerCase().includes(query);
        if (!companyMatch && !contactMatch && !phoneMatch && !serviceMatch) {
          return false;
        }
      }

      // 4. Date filter strictly anchored to IST (honoring wonDate / closedAt for closed deals)
      if (dateFilter !== "all") {
        const dealDate = getDealEffectiveDate(deal);
        if (!dealDate || isNaN(dealDate.getTime())) return false;

        if (dateFilter === "custom") {
          if (!customStartDate && !customEndDate) {
            return true;
          }
          if (customStartDate) {
            const { startOfPeriod } = getISTDateRange("custom", customStartDate, customStartDate);
            if (dealDate < startOfPeriod) return false;
          }
          if (customEndDate) {
            const { endOfPeriod } = getISTDateRange("custom", customEndDate, customEndDate);
            if (dealDate > endOfPeriod) return false;
          }
          return true;
        }

        const rangePreset = dateFilter === "this_week" ? "week" : dateFilter === "this_month" ? "month" : dateFilter;
        const { startOfPeriod, endOfPeriod } = getISTDateRange(
          rangePreset,
          customStartDate,
          customEndDate
        );

        if (dealDate < startOfPeriod || dealDate > endOfPeriod) {
          return false;
        }
      }

      return true;
    });
  }, [deals, serviceFilter, repFilter, searchQuery, dateFilter, customStartDate, customEndDate]);

  // Group deals by stage with stage normalization
  const dealsByStage = useMemo(() => {
    return COLUMNS.reduce(
      (acc, col) => {
        acc[col.id] = filteredDeals.filter((d) => {
          if (col.id === "closed_won") {
            return d.stage === "closed_won" || d.stage === "won";
          }
          if (col.id === "closed_lost") {
            return d.stage === "closed_lost" || d.stage === "lost";
          }
          return d.stage === col.id;
        });
        return acc;
      },
      {} as Record<Stage, Deal[]>
    );
  }, [filteredDeals]);

  const scopedRepId = canManageDeals ? repFilter : currentUserId || "all";

  function getRepScopedDealAmount(deal: Deal): number {
    const full = getDealDisplayAmount(deal);
    if (!scopedRepId || scopedRepId === "all") return full;
    const splits = deal.splits || [];
    if (splits.length >= 2 && splits.some((s) => s.status === "approved")) {
      const match = splits.find((s) => s.repId === scopedRepId && s.status === "approved");
      if (match) return (full * match.percentage) / 100;
    }
    return full;
  }

  // Column statistics aggregations
  function colStats(colId: Stage) {
    const colDeals = dealsByStage[colId] || [];
    const total = colDeals.reduce(
      (sum, d) => sum + getRepScopedDealAmount(d),
      0
    );
    const credits = colDeals.reduce(
      (sum, d) => sum + (Number(d.quantity) || 0),
      0
    );
    return { total, credits, count: colDeals.length };
  }

  // Board total statistics
  const totalPipelineDeals = filteredDeals.length;
  const totalPipelineValue = filteredDeals.reduce(
    (sum, d) => sum + getRepScopedDealAmount(d),
    0
  );

  return (
    <div className="h-full flex flex-col min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 shrink-0">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <KanbanSquare className="w-6 h-6 text-[var(--accent)]" />
            Commercial Deal Pipeline
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Manage active client pipelines, track deals, and drag cards across stages.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => refetch()}
            disabled={isRefetching}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--text-secondary)] bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-lg hover:bg-[var(--bg-surface-2)] hover:text-[var(--text-primary)] transition shadow-2xs"
            title="Refresh Pipeline"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefetching ? "animate-spin text-[var(--accent)]" : ""}`}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            onClick={() => {
              setEditingDeal(null);
              setShowDealModal(true);
            }}
            className="flex items-center gap-2 px-3.5 py-2 bg-[var(--accent)] text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-[var(--accent-hover)] transition shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Deal</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar: Pipeline Type (Service), Date, Rep, and Quick Search */}
      <div className="mb-4 bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-xl p-3 shadow-2xs shrink-0 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap flex-1">
          {/* Pipeline Type (Service Interest) Filter */}
          <div className="relative min-w-[170px]">
            <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[var(--accent)]">
              <Briefcase className="w-3.5 h-3.5" />
            </div>
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] focus:outline-none focus:ring-1.5 focus:ring-[var(--accent)] focus:bg-[var(--bg-surface-1)] transition cursor-pointer appearance-none"
            >
              <option value="all">All Pipeline Types</option>
              {allServiceOptions.map((svc) => (
                <option key={svc} value={svc}>
                  {svc}
                </option>
              ))}
            </select>
            <div className="absolute inset-y-0 right-0 pr-2 flex items-center pointer-events-none text-[var(--text-muted)] text-[10px]">
              ▼
            </div>
          </div>

          {/* Date Filter */}
          <div className="relative min-w-[140px]">
            <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[var(--accent)]">
              <Calendar className="w-3.5 h-3.5" />
            </div>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] focus:outline-none focus:ring-1.5 focus:ring-[var(--accent)] focus:bg-[var(--bg-surface-1)] transition cursor-pointer appearance-none"
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="this_week">This Week</option>
              <option value="this_month">This Month</option>
              <option value="custom">Custom Range...</option>
            </select>
            <div className="absolute inset-y-0 right-0 pr-2 flex items-center pointer-events-none text-[var(--text-muted)] text-[10px]">
              ▼
            </div>
          </div>

          {/* Custom Date Pickers when 'custom' is active */}
          {dateFilter === "custom" && (
            <div className="flex items-center gap-1.5 bg-emerald-50/60 border border-emerald-200 rounded-lg px-2 py-1 animate-in fade-in zoom-in-95 duration-150">
              <span className="text-[11px] text-emerald-800 font-medium">From:</span>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="px-1.5 py-0.5 text-xs bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded text-[var(--text-secondary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />
              <span className="text-[11px] text-emerald-800 font-medium">To:</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="px-1.5 py-0.5 text-xs bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded text-[var(--text-secondary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />
            </div>
          )}

          {/* Representative Filter (Manager / Admin) */}
          {canManageDeals && (
            <div className="relative min-w-[160px]">
              <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[var(--accent)]">
                <User className="w-3.5 h-3.5" />
              </div>
              <select
                value={repFilter}
                onChange={(e) => setRepFilter(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] focus:outline-none focus:ring-1.5 focus:ring-[var(--accent)] focus:bg-[var(--bg-surface-1)] transition cursor-pointer appearance-none"
              >
                <option value="all">All Team Members</option>
                {repOptions.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.name}
                  </option>
                ))}
              </select>
              <div className="absolute inset-y-0 right-0 pr-2 flex items-center pointer-events-none text-[var(--text-muted)] text-[10px]">
                ▼
              </div>
            </div>
          )}

          {/* Search Input */}
          <div className="relative min-w-[160px] sm:w-56">
            <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[var(--text-muted)]">
              <Search className="w-3.5 h-3.5" />
            </div>
            <input
              type="text"
              placeholder="Search company, contact..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg text-xs text-[var(--text-primary)] placeholder-slate-400 focus:outline-none focus:ring-1.5 focus:ring-[var(--accent)] focus:bg-[var(--bg-surface-1)] transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 pr-2 flex items-center text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Active Filters Indicator & Reset All Button */}
        {activeFiltersCount > 0 && (
          <div className="flex items-center gap-2 self-start md:self-center shrink-0">
            <span className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-semibold flex items-center gap-1">
              <Filter className="w-3 h-3 text-[var(--accent)]" />
              {activeFiltersCount} active filter{activeFiltersCount > 1 ? "s" : ""}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs text-[var(--text-muted)] hover:text-rose-600 underline font-medium cursor-pointer transition"
            >
              Reset All
            </button>
          </div>
        )}
      </div>

      {/* Error Notice Ribbon */}
      {isError && (
        <div className="mb-4 p-3.5 rounded-xl border border-rose-200 bg-rose-50/90 text-rose-800 flex items-center justify-between shadow-xs shrink-0">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <div>
              <p className="font-semibold text-xs">Failed to load pipeline deals</p>
              <p className="text-[11px] text-rose-700 font-mono mt-0.5">{(error as Error)?.message || "Unknown error"}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            Retry
          </button>
        </div>
      )}

      {/* Board summary ribbon */}
      <div className="mb-4 bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-xl px-4 py-2.5 flex items-center justify-between text-xs text-[var(--text-secondary)] shadow-2xs shrink-0">
        <div className="flex items-center gap-4 flex-wrap">
          <div>
            <span className="text-[var(--text-muted)]">Total Deals: </span>
            <strong className="text-[var(--text-primary)] font-bold">{totalPipelineDeals}</strong>
            {activeFiltersCount > 0 && deals.length !== totalPipelineDeals && (
              <span className="text-[var(--text-muted)] font-normal ml-1">
                (filtered from {deals.length})
              </span>
            )}
          </div>
          <div className="hidden sm:block text-slate-300">|</div>
          <div>
            <span className="text-[var(--text-muted)]">Active Bookings Value: </span>
            <strong className="text-emerald-700 font-bold">
              {formatCurrency(totalPipelineValue)}
            </strong>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
          <span className="flex items-center gap-1">
            <Trophy className="w-3.5 h-3.5 text-[var(--accent)]" />
            Won: <strong>{colStats("closed_won").count}</strong>
          </span>
          <span className="flex items-center gap-1">
            <XCircle className="w-3.5 h-3.5 text-rose-500" />
            Lost: <strong>{colStats("closed_lost").count}</strong>
          </span>
        </div>
      </div>

      {/* Board Columns Container */}
      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="flex gap-4 overflow-x-auto pb-4 flex-1 scrollbar-thin">
            {COLUMNS.map((col) => {
              const stats = colStats(col.id);
              const columnDeals = dealsByStage[col.id] || [];

              return (
                <div key={col.id} className="flex flex-col w-72 shrink-0">
                  {/* Column Header */}
                  <div
                    className={`rounded-t-xl border border-b-0 ${col.headerBg} px-3.5 py-3 border-t-2 ${col.headerAccent}`}
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-xs uppercase tracking-wide text-[var(--text-secondary)]">
                        {col.label}
                      </h3>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-bold ${col.badgeColor}`}
                      >
                        {stats.count}
                      </span>
                    </div>

                    <div className="mt-1.5 text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-2">
                      <span className="text-[15px] font-extrabold text-[var(--text-primary)] tracking-tight tabular-nums">
                        {formatCurrency(stats.total)}
                      </span>
                      <span>
                        {stats.credits.toLocaleString("en-IN")} units
                      </span>
                    </div>
                  </div>

                  {/* Droppable Column Body */}
                  <Droppable droppableId={col.id}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={`flex-1 border rounded-b-xl p-2 space-y-2.5 min-h-[260px] transition-colors ${
                          snapshot.isDraggingOver
                            ? "bg-emerald-50/50 border-emerald-300 ring-2 ring-[var(--accent)]/20"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface-2)]"
                        }`}
                      >
                        {columnDeals.map((deal, index) => (
                          <Draggable
                            key={deal.id}
                            draggableId={deal.id}
                            index={index}
                          >
                            {(provided, snapshot) => (
                              <div
                                ref={provided.innerRef}
                                {...provided.draggableProps}
                                {...provided.dragHandleProps}
                              >
                                <DealCard
                                  deal={deal}
                                  activeRepFilter={scopedRepId}
                                  isDragging={snapshot.isDragging}
                                  canEdit={canManageDeals || deal.repId === currentUserId}
                                  canDelete={canManageDeals}
                                  onDelete={() => setDealToDelete(deal)}
                                  onClick={() => {
                                    setEditingDeal(deal);
                                    setShowDealModal(true);
                                  }}
                                />
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}

                        {columnDeals.length === 0 && !snapshot.isDraggingOver && (
                          <div className="text-center text-xs text-[var(--text-muted)] py-10 border border-dashed border-[var(--border-hairline)] rounded-lg">
                            No deals in this stage
                          </div>
                        )}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </DragDropContext>
      )}

      {/* Deal Modal */}
      {showDealModal && (
        <DealModal
          key={editingDeal?.id || "new-deal"}
          deal={editingDeal}
          canEdit={
            editingDeal
              ? canManageDeals ||
                (editingDeal.repId === currentUserId &&
                  editingDeal.payment?.opsApprovalStatus !== "approved")
              : true
          }
          canDelete={canManageDeals}
          onClose={() => setShowDealModal(false)}
          onSaved={() => {
            setShowDealModal(false);
            queryClient.invalidateQueries({ queryKey: ["deals"] });
            queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
            queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
            queryClient.invalidateQueries({ queryKey: ["payments"] });
            queryClient.invalidateQueries({ queryKey: ["eod-report"] });
          }}
        />
      )}

      {/* Quick Delete Confirmation Dialog from Card */}
      {dealToDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 backdrop-blur-2xs animate-in fade-in duration-150">
          <div className="bg-[var(--bg-surface-1)] rounded-xl shadow-2xl max-w-sm w-full p-5 border border-[var(--border-hairline)] space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  Delete Deal from Pipeline?
                </h4>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Are you sure you want to delete the deal for{" "}
                  <strong>
                    {dealToDelete.lead?.companyName ||
                      dealToDelete.lead?.contactName ||
                      "this customer"}
                  </strong>{" "}
                  ({formatCurrency(getDealDisplayAmount(dealToDelete))})?
                  This action is permanent and will remove it from the pipeline metrics.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setDealToDelete(null)}
                disabled={deleteMutation.isPending}
                className="px-3.5 py-1.5 text-xs text-[var(--text-secondary)] border border-[var(--border-hairline)] rounded-lg hover:bg-[var(--bg-surface-2)] font-medium transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(dealToDelete.id)}
                disabled={deleteMutation.isPending}
                className="px-4 py-1.5 text-xs bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold flex items-center gap-1.5 shadow-xs transition"
              >
                {deleteMutation.isPending ? (
                  <>
                    <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    Yes, Delete Deal
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal (triggered when deal moves to closed_won or payment_pending) */}
      {paymentDeal && (
        <PaymentModal
          deal={paymentDeal}
          onClose={() => setPaymentDeal(null)}
          onSaved={() => {
            setPaymentDeal(null);
            queryClient.invalidateQueries({ queryKey: ["deals"] });
            queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
            toast.success("Payment submitted for ops verification");
          }}
        />
      )}
    </div>
  );
}
