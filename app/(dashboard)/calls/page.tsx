"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  PhoneCall,
  Phone,
  MessageCircle,
  Clock,
  User,
  Building2,
  Download,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  PhoneOff,
  Smartphone,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  HelpCircle,
  X,
  Copy,
  Check,
  Users,
  Flame,
} from "lucide-react";
import {
  formatDateTime,
  formatDuration,
  buildTelLink,
  buildWALink,
  WA_PITCH,
  cn,
  getISTDateRange,
} from "@/lib/utils";
import { useSession } from "@/components/layout/SessionProvider";
import { LeadDetailModal } from "@/components/leads/LeadDetailModal";
import { AudioRecordingPlayer } from "@/components/calls/AudioRecordingPlayer";
import { buildCsvRow } from "@/lib/url-safety";
import { toast } from "sonner";

interface CallLogItem {
  id: string;
  leadId: string;
  repId: string;
  disposition: string;
  durationSeconds: number;
  remark: string | null;
  recordingUrl?: string | null;
  logSource?: string | null;
  isInterested?: boolean;
  rnrAttempt?: number | null;
  callTimestamp: string;
  lead: {
    id: string;
    phoneNumber: string;
    contactName: string | null;
    companyName: string | null;
    businessVertical: string | null;
    status: string;
  };
  rep: {
    id: string;
    fullName: string;
    email: string;
  };
}

interface CallsResponse {
  calls: CallLogItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: {
    totalCalls: number;
    connectedCalls: number;
    connectedRate: number;
    interestedCalls?: number;
    interestedRate?: number;
    totalDurationSeconds: number;
    avgDurationSeconds: number;
  };
}

const DISPOSITION_BADGES: Record<
  string,
  { label: string; bg: string; text: string; border: string }
> = {
  Interested: {
    label: "Interested Lead",
    bg: "bg-orange-50",
    text: "text-orange-700",
    border: "border-orange-200",
  },
  Connected: {
    label: "Connected",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  "Connected Call": {
    label: "Connected Call",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  RNR: {
    label: "Ringing No Response",
    bg: "bg-amber-50",
    text: "text-amber-700",
    border: "border-amber-200",
  },
  Callback: {
    label: "Callback Requested",
    bg: "bg-blue-50",
    text: "text-blue-700",
    border: "border-blue-200",
  },
  "Demo Scheduled": {
    label: "Demo Scheduled",
    bg: "bg-purple-50",
    text: "text-purple-700",
    border: "border-purple-200",
  },
  "Demo Done": {
    label: "Demo Completed",
    bg: "bg-teal-50",
    text: "text-teal-700",
    border: "border-teal-200",
  },
  "Demo Completed": {
    label: "Demo Completed",
    bg: "bg-teal-50",
    text: "text-teal-700",
    border: "border-teal-200",
  },
  "Not Interested": {
    label: "Not Interested",
    bg: "bg-[var(--bg-surface-2)]",
    text: "text-[var(--text-secondary)]",
    border: "border-[var(--border-hairline)]",
  },
  "Already Using Our Service": {
    label: "Already Using Our Service",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  "Already Using": {
    label: "Already Using Our Service",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  "Already Purchased or Using Other Company Service": {
    label: "Already Purchased / Other Company",
    bg: "bg-orange-50",
    text: "text-orange-700",
    border: "border-orange-200",
  },
  "Future Requirement": {
    label: "Future Requirement",
    bg: "bg-sky-50",
    text: "text-sky-700",
    border: "border-sky-200",
  },
  Invalid: {
    label: "Invalid Number",
    bg: "bg-rose-50",
    text: "text-rose-700",
    border: "border-rose-200",
  },
};

export default function CallLogsPage() {
  const { role, userId, userName, userEmail, userPhone } = useSession();
  const isLevel2 = role === "sales_manager";
  const isManagerOrAdmin = role === "super_admin" || role === "sales_manager";

  // Level 2 Sales Manager subtab state: 'own' (My Call Logs) vs 'team' (Whole Team Call Logs)
  const [managerSubtab, setManagerSubtab] = useState<"own" | "team">("own");

  // Filter state
  const [dateFilter, setDateFilter] = useState<"today" | "yesterday" | "7d" | "30d" | "all" | "custom">("today");
  const [customDateFrom, setCustomDateFrom] = useState("");
  const [customDateTo, setCustomDateTo] = useState("");
  const [selectedRep, setSelectedRep] = useState("all");
  const [selectedDisposition, setSelectedDisposition] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [recordedOnly, setRecordedOnly] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [showAndroidModal, setShowAndroidModal] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  // Compute dateFrom and dateTo based on filter strictly anchored to IST
  function getDateParams() {
    if (dateFilter === "all") return {};
    if (dateFilter === "today") {
      const { startOfPeriod, endOfPeriod } = getISTDateRange("today");
      return { dateFrom: startOfPeriod.toISOString(), dateTo: endOfPeriod.toISOString() };
    }
    if (dateFilter === "yesterday") {
      const { startOfPeriod, endOfPeriod } = getISTDateRange("yesterday");
      return { dateFrom: startOfPeriod.toISOString(), dateTo: endOfPeriod.toISOString() };
    }
    if (dateFilter === "7d") {
      const { startOfPeriod, endOfPeriod } = getISTDateRange("week");
      return { dateFrom: startOfPeriod.toISOString(), dateTo: endOfPeriod.toISOString() };
    }
    if (dateFilter === "30d") {
      const { startOfPeriod, endOfPeriod } = getISTDateRange("30d");
      return { dateFrom: startOfPeriod.toISOString(), dateTo: endOfPeriod.toISOString() };
    }
    if (dateFilter === "custom") {
      const { startOfPeriod, endOfPeriod } = getISTDateRange("custom", customDateFrom, customDateTo);
      return {
        ...(customDateFrom ? { dateFrom: startOfPeriod.toISOString() } : {}),
        ...(customDateTo ? { dateTo: endOfPeriod.toISOString() } : {}),
      };
    }
    return {};
  }

  const { dateFrom, dateTo } = getDateParams();

  // Fetch Team members for Rep dropdown if manager/admin
  const { data: teamData } = useQuery({
    queryKey: ["team-list"],
    queryFn: async () => {
      const res = await fetch("/api/team");
      if (!res.ok) return { users: [] };
      return res.json();
    },
    enabled: isManagerOrAdmin,
  });

  // Determine effectiveRep based on role and Level 2 subtab
  const effectiveRep = isLevel2
    ? (managerSubtab === "own" ? userId : selectedRep)
    : (role === "sales_rep" ? userId : selectedRep);

  // Fetch Call Logs
  const { data, isLoading, isFetching, refetch } = useQuery<CallsResponse>({
    queryKey: [
      "call-logs",
      page,
      effectiveRep,
      selectedDisposition,
      search,
      dateFrom,
      dateTo,
    ],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", page.toString());
      params.set("limit", "10");
      if (effectiveRep && effectiveRep !== "all") params.set("repId", effectiveRep);
      if (selectedDisposition !== "all") params.set("disposition", selectedDisposition);
      if (search.trim()) params.set("search", search.trim());
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await fetch(`/api/calls?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch call logs");
      return res.json();
    },
    refetchInterval: 60_000, // Poll every 60s
    refetchOnWindowFocus: false,
  });

  const calls = data?.calls || [];
  const displayedCalls = recordedOnly ? calls.filter((c) => Boolean(c.recordingUrl)) : calls;
  const summary = data?.summary || {
    totalCalls: 0,
    connectedCalls: 0,
    connectedRate: 0,
    interestedCalls: 0,
    interestedRate: 0,
    totalDurationSeconds: 0,
    avgDurationSeconds: 0,
  };
  const pagination = data?.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 };

  async function handlePushToDial(phoneNumber: string, leadId?: string, contactName?: string | null, companyName?: string | null) {
    if (!phoneNumber) return;
    try {
      const res = await fetch("/api/telephony/push-to-dial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          phoneNumber,
          contactName,
          companyName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to trigger Textora Dialer");
        return;
      }
      toast.success(`📲 Calling ${phoneNumber} via your paired Textora Dialer phone!`);
    } catch {
      toast.error("Network error triggering call");
    }
  }

  // CSV Exporter
  function handleExportCSV() {
    if (!isManagerOrAdmin) {
      toast.error("Export is restricted to Sales Managers and Super Admins.");
      return;
    }
    if (calls.length === 0) {
      toast.error("No call records to export");
      return;
    }

    const headers = [
      "Call Timestamp",
      "Lead Phone",
      "Contact Name",
      "Company Name",
      "Representative",
      "Disposition",
      "Duration (Sec)",
      "Duration (Formatted)",
      "Remarks",
    ];

    const csvLines = [
      buildCsvRow(headers),
      ...calls.map((c) =>
        buildCsvRow([
          c.callTimestamp,
          c.lead.phoneNumber,
          c.lead.contactName || "",
          c.lead.companyName || "",
          c.rep.fullName,
          c.disposition,
          c.durationSeconds,
          formatDuration(c.durationSeconds),
          c.remark || "",
        ])
      ),
    ];

    const csvContent = csvLines.join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `call-logs-${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Call logs exported to CSV ✅");
  }

  function handleCopyCurl() {
    const curlCommand = `curl -X POST https://YOUR_CRM_DOMAIN/api/calls \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer <USER_JWT_TOKEN>" \\
  -d '{
    "phoneNumber": "9902101007",
    "durationSeconds": 145,
    "disposition": "Connected",
    "callTimestamp": "${new Date().toISOString()}",
    "remark": "Call synced from Android SIM dialer"
  }'`;
    navigator.clipboard.writeText(curlCommand);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 2000);
    toast.success("API snippet copied to clipboard");
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-[var(--accent)] text-white rounded-xl shadow-xs">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">
                Call Logs & Telephony
              </h1>
              <p className="text-sm text-[var(--text-muted)] mt-0.5">
                Real-time tracking of dialed numbers, connected times, talk duration, and call outcomes
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => setShowAndroidModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 text-sm font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80 rounded-xl transition shadow-xs"
          >
            <Smartphone className="w-4 h-4 text-[var(--accent)]" />
            <span>Mobile Companion Sync</span>
          </button>

          {isManagerOrAdmin && (
            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold bg-[var(--bg-surface-1)] text-[var(--text-secondary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-surface-2)] rounded-xl transition shadow-xs cursor-pointer"
            >
              <Download className="w-4 h-4 text-[var(--text-muted)]" />
              <span>Export CSV</span>
            </button>
          )}

          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="p-2 bg-[var(--bg-surface-1)] text-[var(--text-secondary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-surface-2)] rounded-xl transition shadow-xs disabled:opacity-50"
            title="Refresh logs"
          >
            <RefreshCw className={cn("w-4 h-4", isFetching && "animate-spin text-[var(--accent)]")} />
          </button>
        </div>
      </div>

      {/* Level 2 Manager Subtabs */}
      {isLevel2 && (
        <div className="flex items-center gap-2 bg-[var(--bg-surface-2)] p-1.5 rounded-2xl w-fit border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => {
              setManagerSubtab("own");
              setPage(1);
            }}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer",
              managerSubtab === "own"
                ? "bg-[var(--accent)] text-white shadow-emerald-600/25"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/60"
            )}
          >
            <User className="w-3.5 h-3.5" />
            <span>My Call Logs</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setManagerSubtab("team");
              setPage(1);
            }}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer",
              managerSubtab === "team"
                ? "bg-[var(--accent)] text-white shadow-emerald-600/25"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/60"
            )}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Whole Team Call Logs</span>
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-medium">
            <span>Total Calls</span>
            <Phone className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)] mt-2">
            {summary.totalCalls.toLocaleString("en-IN")}
          </p>
          <span className="text-[11px] text-[var(--text-muted)] mt-0.5 block">Recorded attempts</span>
        </div>

        <div className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-medium">
            <span>Connected</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-[var(--accent)] mt-2">
            {summary.connectedCalls.toLocaleString("en-IN")}
          </p>
          <span className="text-[11px] text-[var(--accent)]/80 font-medium mt-0.5 block">
            {summary.connectedRate}% connection rate
          </span>
        </div>

        <div className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-medium">
            <span>Interested Leads</span>
            <Flame className="w-4 h-4 text-orange-500" />
          </div>
          <p className="text-2xl font-bold text-orange-600 mt-2">
            {(summary.interestedCalls ?? 0).toLocaleString("en-IN")}
          </p>
          <span className="text-[11px] text-orange-600/80 font-medium mt-0.5 block">
            {summary.interestedRate ?? (summary.connectedCalls > 0 ? Math.round(((summary.interestedCalls ?? 0) / summary.connectedCalls) * 100) : 0)}% conversion
          </span>
        </div>

        <div className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-medium">
            <span>Total Talk Time</span>
            <Clock className="w-4 h-4 text-teal-500" />
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)] mt-2">
            {formatDuration(summary.totalDurationSeconds)}
          </p>
          <span className="text-[11px] text-[var(--text-muted)] mt-0.5 block">Cumulative conversation</span>
        </div>

        <div className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-medium">
            <span>Avg Talk Duration</span>
            <Layers className="w-4 h-4 text-purple-500" />
          </div>
          <p className="text-2xl font-bold text-[var(--text-primary)] mt-2">
            {formatDuration(summary.avgDurationSeconds)}
          </p>
          <span className="text-[11px] text-[var(--text-muted)] mt-0.5 block">Per call average</span>
        </div>

        <div className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-medium">
            <span>No Answer (RNR)</span>
            <PhoneOff className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-amber-600 mt-2">
            {(summary.totalCalls - summary.connectedCalls).toLocaleString("en-IN")}
          </p>
          <span className="text-[11px] text-[var(--text-muted)] mt-0.5 block">Ringing / Not picked</span>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-2xl p-4 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Date presets */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {[
              { id: "today", label: "Today" },
              { id: "yesterday", label: "Yesterday" },
              { id: "7d", label: "Last 7 Days" },
              { id: "30d", label: "Last 30 Days" },
              { id: "all", label: "All Time" },
              { id: "custom", label: "Custom Date" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setDateFilter(p.id as any);
                  setPage(1);
                }}
                className={cn(
                  "px-3 py-1.5 text-xs font-semibold rounded-lg transition whitespace-nowrap",
                  dateFilter === p.id
                    ? "bg-slate-900 text-white shadow-xs"
                    : "bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:bg-gray-200/80"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search phone, company, contact..."
              className="w-full text-xs pl-9 pr-3 py-2 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-xl outline-none focus:ring-2 focus:ring-[var(--accent)] focus:bg-[var(--bg-surface-1)] text-[var(--text-primary)]"
            />
          </div>
        </div>

        {/* Custom date range picker (if custom selected) */}
        {dateFilter === "custom" && (
          <div className="flex items-center gap-3 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-muted)] font-medium">From:</span>
              <input
                type="date"
                value={customDateFrom}
                onChange={(e) => {
                  setCustomDateFrom(e.target.value);
                  setPage(1);
                }}
                className="text-xs px-2.5 py-1.5 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-muted)] font-medium">To:</span>
              <input
                type="date"
                value={customDateTo}
                onChange={(e) => {
                  setCustomDateTo(e.target.value);
                  setPage(1);
                }}
                className="text-xs px-2.5 py-1.5 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
            </div>
          </div>
        )}

        {/* Dropdown Filters (Disposition & Representative) */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--border-hairline)] text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--text-muted)] font-medium">Disposition:</span>
            <select
              value={selectedDisposition}
              onChange={(e) => {
                setSelectedDisposition(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-lg text-[var(--text-primary)] font-medium outline-none focus:ring-2 focus:ring-[var(--accent)]"
            >
              <option value="all">All Dispositions</option>
              <option value="Interested">🔥 Interested</option>
              <option value="Connected">Connected</option>
              <option value="RNR">RNR (All Attempts)</option>
              <option value="RNR1">RNR 1 (1st Attempt)</option>
              <option value="RNR2">RNR 2 (2nd Attempt)</option>
              <option value="RNR3">RNR 3 (3rd Attempt)</option>
              <option value="RNR4">RNR 4+ (4th+ Attempt)</option>
              <option value="Callback">Callback</option>
              <option value="Demo Scheduled">Demo Scheduled</option>
              <option value="Demo Done">Demo Done</option>
              <option value="Not Interested">Not Interested</option>
              <option value="Already Using Our Service">Already Using Our Service</option>
              <option value="Already Purchased or Using Other Company Service">Already Purchased or Using Other Company Service</option>
              <option value="Future Requirement">Future Requirement</option>
              <option value="Invalid">Invalid</option>
            </select>
          </div>

          {isLevel2 && managerSubtab === "own" && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 font-semibold text-xs">
              <User className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Viewing: {userName || "My Calls"} (Personal Queue)</span>
            </div>
          )}

          {isManagerOrAdmin && (!isLevel2 || managerSubtab === "team") && (
            <div className="flex items-center gap-1.5">
              <span className="text-[var(--text-muted)] font-medium">Representative:</span>
              <select
                value={selectedRep}
                onChange={(e) => {
                  setSelectedRep(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-lg text-[var(--text-primary)] font-medium outline-none focus:ring-2 focus:ring-[var(--accent)]"
              >
                <option value="all">All Team Members (Aggregated)</option>
                {(teamData?.users || []).some((u: any) => u.role === "sales_manager") && (
                  <optgroup label="Level 2 • Sales Managers">
                    {(teamData?.users || [])
                      .filter((u: any) => u.role === "sales_manager")
                      .map((u: any) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} (Manager)
                        </option>
                      ))}
                  </optgroup>
                )}
                {(teamData?.users || []).some((u: any) => u.role === "sales_rep") && (
                  <optgroup label="Level 1 • Sales Representatives">
                    {(teamData?.users || [])
                      .filter((u: any) => u.role === "sales_rep")
                      .map((u: any) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} (Rep)
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedDisposition(selectedDisposition === "Interested" ? "all" : "Interested");
              setPage(1);
            }}
            className={cn(
              "px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer",
              selectedDisposition === "Interested"
                ? "bg-orange-600 text-white border-orange-600 shadow-2xs"
                : "bg-[var(--bg-surface-1)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-2)]"
            )}
          >
            <span>🔥 Interested Only</span>
            {summary.interestedCalls !== undefined && summary.interestedCalls > 0 && (
              <span
                className={cn(
                  "px-1.5 py-0.2 rounded-full text-[10px] font-bold",
                  selectedDisposition === "Interested" ? "bg-orange-800 text-white" : "bg-orange-100 text-orange-800"
                )}
              >
                {summary.interestedCalls}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setRecordedOnly(!recordedOnly)}
            className={cn(
              "px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer",
              recordedOnly
                ? "bg-[var(--accent)] text-white border-emerald-600 shadow-2xs"
                : "bg-[var(--bg-surface-1)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-2)]"
            )}
          >
            <span>🎙️ With Call Recording</span>
            {calls.filter((c) => Boolean(c.recordingUrl)).length > 0 && (
              <span
                className={cn(
                  "px-1.5 py-0.2 rounded-full text-[10px] font-bold",
                  recordedOnly ? "bg-emerald-800 text-white" : "bg-emerald-100 text-emerald-800"
                )}
              >
                {calls.filter((c) => Boolean(c.recordingUrl)).length}
              </span>
            )}
          </button>

          <div className="flex items-center gap-1 bg-amber-50/70 border border-amber-200/80 rounded-lg p-0.5">
            {[
              { id: "RNR1", label: "RNR 1" },
              { id: "RNR2", label: "RNR 2" },
              { id: "RNR3", label: "RNR 3" },
              { id: "RNR4", label: "RNR 4+" },
            ].map((item) => {
              const active = selectedDisposition === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedDisposition(active ? "all" : item.id);
                    setPage(1);
                  }}
                  className={cn(
                    "px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer",
                    active
                      ? "bg-amber-600 text-white shadow-2xs"
                      : "text-amber-800 hover:bg-amber-100"
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="ml-auto text-[var(--text-muted)] font-medium">
            Showing {calls.length} of {pagination.total} calls
          </div>
        </div>
      </div>

      {/* Main Call Log Table */}
      <div className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-2xl shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-xs text-[var(--text-muted)] font-medium">Retrieving call logs...</p>
          </div>
        ) : calls.length === 0 ? (
          <div className="text-center py-20 px-4">
            <div className="w-12 h-12 bg-[var(--bg-surface-2)] rounded-2xl flex items-center justify-center mx-auto mb-3 text-[var(--text-muted)]">
              <PhoneCall className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">No Call Logs Found</h3>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto mt-1">
              No calls match the selected date or filters. Start calling prospects from the dialer
              or sync calls from the Android companion app.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-surface-2)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3.5 px-4">Connected Time</th>
                  <th className="py-3.5 px-4">Prospect / Lead</th>
                  {isManagerOrAdmin && <th className="py-3.5 px-4">Representative</th>}
                  <th className="py-3.5 px-4 text-center">Status / Outcome</th>
                  <th className="py-3.5 px-4 text-center">Talk Duration</th>
                  <th className="py-3.5 px-4">Call Audio / QA Audit</th>
                  <th className="py-3.5 px-4">Notes & Remarks</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[var(--text-secondary)]">
                {displayedCalls.map((call) => {
                  const badge = DISPOSITION_BADGES[call.disposition] || {
                    label: call.disposition,
                    bg: "bg-[var(--bg-surface-2)]",
                    text: "text-[var(--text-secondary)]",
                    border: "border-[var(--border-hairline)]",
                  };
                  const telLink = buildTelLink(call.lead.phoneNumber);
                  const waLink = buildWALink(call.lead.phoneNumber, {
                    repName: userName,
                    repEmail: userEmail,
                    repPhone: userPhone,
                    contactName: call.lead.contactName,
                  });

                  return (
                    <tr
                      key={call.id}
                      onClick={() => setSelectedLeadId(call.lead.id)}
                      className="hover:bg-[var(--bg-surface-2)] transition group cursor-pointer"
                      title="Click row to open lead dossier"
                    >
                      {/* Timestamp */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {formatDateTime(call.callTimestamp)}
                        </div>
                        {/* Log source badge — Distinguishes verified Connected calls, APK manual disposition, and SIM attempts */}
                        {(() => {
                          const isRnr = ["RNR", "Ringing No Response", "Ring No Response", "Invalid"].includes(call.disposition);
                          const isConnected = call.durationSeconds > 0 && !isRnr;

                          if (call.logSource === "inbound_sim") {
                            return (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1 w-fit">
                                📥 Inbound SIM Call
                              </span>
                            );
                          }
                          if (call.logSource === "apk_manual") {
                            return (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                📱 APK Call Update
                              </span>
                            );
                          }
                          if (isConnected) {
                            return (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                📞 Connected Call
                              </span>
                            );
                          }
                          return (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-surface-2)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
                              📱 SIM Dialed
                            </span>
                          );
                        })()}
                      </td>

                      {/* Lead / Prospect */}
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col">
                          <button
                            type="button"
                            onClick={() => setSelectedLeadId(call.lead.id)}
                            className="font-bold text-[var(--text-primary)] hover:text-[var(--accent)] text-left transition flex items-center gap-1"
                          >
                            <span>{call.lead.companyName || "Personal Contact"}</span>
                            <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition text-[var(--accent)]" />
                          </button>

                          <div className="flex items-center gap-1.5 text-[var(--text-muted)] mt-0.5">
                            {call.lead.contactName && (
                              <span className="text-[var(--text-secondary)] font-medium">
                                {call.lead.contactName} •
                              </span>
                            )}
                            <span className="font-mono text-[var(--text-secondary)]">{call.lead.phoneNumber}</span>
                          </div>

                          {call.lead.businessVertical && (
                            <span className="text-[10px] text-[var(--text-muted)] mt-0.5">
                              Vertical: {call.lead.businessVertical}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Rep (Visible only for Level 2 Managers & Level 3 Admins) */}
                      {isManagerOrAdmin && (
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <div className="w-6 h-6 rounded-full bg-[var(--bg-surface-2)] text-[var(--text-secondary)] flex items-center justify-center font-bold text-[10px]">
                              {call.rep.fullName.charAt(0)}
                            </div>
                            <div>
                              <p className="font-medium text-[var(--text-primary)] leading-tight">
                                {call.rep.fullName}
                              </p>
                              <p className="text-[10px] text-[var(--text-muted)] leading-tight">
                                {call.rep.email}
                              </p>
                            </div>
                          </div>
                        </td>
                      )}

                      {/* Disposition */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span
                            className={cn(
                              "inline-flex items-center px-2.5 py-1 rounded-full font-semibold border text-xs shadow-2xs",
                              badge.bg,
                              badge.text,
                              badge.border
                            )}
                          >
                            {badge.label}
                          </span>
                          {call.rnrAttempt && call.rnrAttempt > 0 && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                              RNR {call.rnrAttempt}
                            </span>
                          )}
                          {call.isInterested && call.disposition !== "Interested" && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                              🔥 Interested
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Duration */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {call.durationSeconds > 0 ? (
                          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-mono font-semibold border border-emerald-200">
                            <Clock className="w-3 h-3" />
                            {formatDuration(call.durationSeconds)}
                          </div>
                        ) : (
                          <span className="text-[var(--text-muted)] font-mono">0s</span>
                        )}
                      </td>

                      {/* Call Audio / QA Audit */}
                      <td className="py-3.5 px-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {call.recordingUrl ? (
                          <AudioRecordingPlayer
                            recordingUrl={call.recordingUrl}
                            durationSeconds={call.durationSeconds}
                          />
                        ) : (
                          <span className="text-[11px] text-[var(--text-muted)] italic flex items-center gap-1">
                            <PhoneOff className="w-3 h-3 text-gray-300" />
                            No recording
                          </span>
                        )}
                      </td>

                      {/* Remarks */}
                      <td className="py-3.5 px-4 max-w-xs">
                        {call.remark ? (
                          <p className="text-[var(--text-secondary)] line-clamp-2 bg-[var(--bg-surface-2)] p-2 rounded-lg border border-[var(--border-hairline)]">
                            {call.remark}
                          </p>
                        ) : (
                          <span className="text-[var(--text-muted)] italic text-[11px]">No notes</span>
                        )}
                      </td>

                      {/* Quick Actions */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePushToDial(
                                call.lead.phoneNumber,
                                call.lead.id,
                                call.lead.contactName,
                                call.lead.companyName
                              );
                            }}
                            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                            title="Call Prospect via Textora Dialer Phone"
                          >
                            <Phone className="w-4 h-4" />
                          </button>
                          <a
                            href={waLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1.5 text-[var(--text-muted)] hover:text-green-600 hover:bg-green-50 rounded-lg transition"
                            title="WhatsApp Pitch"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLeadId(call.lead.id);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:bg-slate-900 hover:text-white rounded-lg transition cursor-pointer"
                          >
                            Dossier
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination footer */}
        {pagination.totalPages > 1 && (
          <div className="p-4 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-2)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>
              Showing page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.total} total calls)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-3 py-1.5 bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-lg hover:bg-[var(--bg-surface-2)] disabled:opacity-50 font-medium flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Previous
              </button>
              <button
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                disabled={page >= pagination.totalPages}
                className="px-3 py-1.5 bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-lg hover:bg-[var(--bg-surface-2)] disabled:opacity-50 font-medium flex items-center gap-1 cursor-pointer"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Lead Dossier Modal */}
      {selectedLeadId && (
        <LeadDetailModal
          leadId={selectedLeadId}
          onClose={() => setSelectedLeadId(null)}
          onLeadUpdated={() => refetch()}
        />
      )}

      {/* Android Mobile Companion Setup Modal */}
      {showAndroidModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-[var(--bg-surface-1)] rounded-2xl max-w-xl w-full p-6 shadow-2xl relative space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-[var(--accent)] text-white rounded-xl">
                  <Smartphone className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[var(--text-primary)]">
                    Android Companion App (100% Free SIM Tracking)
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Proprietary background service for sales representatives
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAndroidModal(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-secondary)] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs text-[var(--text-secondary)]">
              <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1.5">
                <p className="font-semibold text-emerald-950 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                  Zero Third-Party Call Charges
                </p>
                <p className="text-emerald-800 leading-relaxed">
                  The Android companion app runs on sales reps&apos; devices, uses their standard SIM
                  unlimited voice plan, and reads the native telecom log (
                  <code className="bg-emerald-100 text-emerald-900 px-1 rounded">CallLog.Calls</code>
                  ) to record exact connected seconds and timestamps without paying telephony fees.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-[var(--text-primary)] uppercase tracking-wide text-[11px]">
                  How to sync calls from phone to this dashboard:
                </h4>
                <ol className="list-decimal list-inside space-y-1.5 text-[var(--text-secondary)]">
                  <li>
                    <strong>Install APK:</strong> Install the Textora Companion App on the sales
                    rep&apos;s Android phone.
                  </li>
                  <li>
                    <strong>Grant Permission:</strong> Enable{" "}
                    <code className="bg-[var(--bg-surface-2)] px-1 py-0.5 rounded font-mono text-[var(--text-primary)]">
                      READ_CALL_LOG
                    </code>{" "}
                    when prompted.
                  </li>
                  <li>
                    <strong>Automatic Pushes:</strong> Every outbound call made by the rep
                    automatically sends a POST request with the exact duration to{" "}
                    <code className="bg-[var(--bg-surface-2)] px-1 py-0.5 rounded font-mono text-[var(--text-primary)]">
                      /api/calls
                    </code>
                    .
                  </li>
                </ol>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--text-primary)] text-[11px] uppercase tracking-wide">
                    API Endpoint Specification
                  </span>
                  <button
                    onClick={handleCopyCurl}
                    className="flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)]"
                  >
                    {copiedCurl ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy cURL
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3 bg-slate-950 text-slate-200 rounded-xl font-mono text-[11px] overflow-x-auto leading-relaxed border border-slate-800">
{`POST /api/calls
Authorization: Bearer <USER_JWT_TOKEN>
Content-Type: application/json

{
  "phoneNumber": "9902101007",
  "durationSeconds": 145,
  "disposition": "Connected",
  "callTimestamp": "${new Date().toISOString()}",
  "remark": "Call synced from Android SIM dialer"
}`}
                </pre>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setShowAndroidModal(false)}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl font-semibold text-xs hover:bg-slate-800 transition shadow-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
