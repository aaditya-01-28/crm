"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  X,
  ArrowLeft,
  Phone,
  PhoneIncoming,
  MessageCircle,
  Clock,
  Video,
  FileText,
  DollarSign,
  Building2,
  User,
  Tag,
  CheckCircle2,
  Calendar,
  AlertCircle,
  Plus,
  Edit3,
  Check,
  Languages,
  UserCheck,
  Trash2,
  Smartphone,
  ExternalLink,
  ArrowRightLeft,
} from "lucide-react";
import {
  buildTelLink,
  buildWALink,
  WA_PITCH,
  formatDateTime,
  toUtcIsoString,
  formatCurrency,
  cn,
  SERVICE_INTERESTS,
  LEAD_LANGUAGES,
  getLanguageMeta,
  formatLanguageLabels,
  hasLanguageMatch,
  parseServices,
} from "@/lib/utils";
import { MultiServiceSelect } from "@/components/common/MultiServiceSelect";
import { sanitizeExternalUrl } from "@/lib/url-safety";
import { MultiLanguageSelect } from "@/components/common/MultiLanguageSelect";
import { DateTime12hInput } from "@/components/common/DateTime12hInput";
import { AudioRecordingPlayer } from "@/components/calls/AudioRecordingPlayer";
import { toast } from "sonner";
import { useCanAssignLeads, useIsAdmin, useSession } from "@/components/layout/SessionProvider";
import { isManagerOrAdmin } from "@/lib/rbac";

interface LeadDetailModalProps {
  leadId: string;
  onClose: () => void;
  onLeadUpdated?: () => void;
}

const STATUS_OPTIONS = [
  { value: "new", label: "New Lead", color: "bg-blue-100 text-blue-800" },
  { value: "interested", label: "Interested 🔥", color: "bg-orange-100 text-orange-800" },
  { value: "callback", label: "Callback Required", color: "bg-indigo-100 text-indigo-800" },
  { value: "demo_scheduled", label: "Demo Scheduled", color: "bg-purple-100 text-purple-800" },
  { value: "demo_done", label: "Demo Done", color: "bg-teal-100 text-teal-800" },
  { value: "deal_created", label: "Deal in Pipeline", color: "bg-amber-100 text-amber-800" },
  { value: "won", label: "Closed Won 🏆", color: "bg-green-100 text-green-800" },
  { value: "lost", label: "Closed Lost", color: "bg-red-100 text-red-800" },
  { value: "rnr", label: "Ringing No Response (RNR)", color: "bg-yellow-100 text-yellow-800" },
  { value: "not_interested", label: "Not Interested", color: "bg-[var(--bg-surface-2)] text-[var(--text-secondary)]" },
  { value: "already_using", label: "Already Using Our Service", color: "bg-emerald-100 text-emerald-800" },
  { value: "already_purchased", label: "Already Purchased or Using Other Company Service", color: "bg-orange-100 text-orange-800" },
  { value: "future_requirement", label: "Future Requirement", color: "bg-sky-100 text-sky-800" },
  { value: "invalid", label: "Invalid Number", color: "bg-rose-100 text-rose-800" },
];

export function LeadDetailModal({ leadId, onClose, onLeadUpdated }: LeadDetailModalProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"timeline" | "tasks" | "deals">("timeline");
  const [showLogNote, setShowLogNote] = useState(false);
  const [disposition, setDisposition] = useState("Connected");
  const [isInterested, setIsInterested] = useState(false);
  const [remark, setRemark] = useState("");
  const [callbackDatetime, setCallbackDatetime] = useState("");
  const [demoDatetime, setDemoDatetime] = useState("");
  const [activityTimestamp, setActivityTimestamp] = useState("");
  const [decisionMakerName, setDecisionMakerName] = useState("");
  const [meetingLink, setMeetingLink] = useState("");
  const [submittingLog, setSubmittingLog] = useState(false);
  const canAssign = useCanAssignLeads();
  const isLevel3Admin = useIsAdmin();
  const { role, userId, userName, userEmail, userPhone } = useSession();

  // Delete lead state (Level 3 Super Admin only)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Transfer lead state (Level 2 & Level 3 — keeps full history)
  const [showTransferBox, setShowTransferBox] = useState(false);
  const [transferTargetRepId, setTransferTargetRepId] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [isTransferring, setIsTransferring] = useState(false);

  const canEditLogs = isManagerOrAdmin(role);

  const { data: teamListData } = useQuery<{
    users?: Array<{ id: string; fullName: string; role: string; language?: string | null; isActive?: boolean }>;
  }>({
    queryKey: ["team-transfer-list"],
    queryFn: async () => {
      const res = await fetch("/api/team");
      if (!res.ok) return { users: [] };
      return res.json();
    },
    enabled: canEditLogs && showTransferBox,
  });

  const transferReps = (teamListData?.users || []).filter(
    (u) => u.isActive !== false && ["sales_rep", "sales_manager", "super_admin"].includes(u.role)
  );

  async function handleTransferLead(e: React.FormEvent) {
    e.preventDefault();
    if (!transferTargetRepId) {
      toast.error("Please select a team member to transfer to.");
      return;
    }
    setIsTransferring(true);
    try {
      const res = await fetch("/api/leads/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadIds: [leadId],
          targetRepId: transferTargetRepId,
          reason: transferReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to transfer lead");
      toast.success(data.message || "Lead transferred with full history ✅");
      setShowTransferBox(false);
      setTransferTargetRepId("");
      setTransferReason("");
      queryClient.invalidateQueries({ queryKey: ["lead-detail", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      queryClient.invalidateQueries({ queryKey: ["agenda"] });
      queryClient.invalidateQueries({ queryKey: ["deals"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      onLeadUpdated?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to transfer lead");
    } finally {
      setIsTransferring(false);
    }
  }

  const isoToLocalInput = (iso: string | null | undefined) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // Delete timeline log / task / deal state
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null);
  const [confirmDeleteDealId, setConfirmDeleteDealId] = useState<string | null>(null);
  const [deletingDealId, setDeletingDealId] = useState<string | null>(null);

  const formatClosingNotes = (raw: string | null | undefined) => {
    if (!raw) return "";
    const trimmed = raw.trim();
    if (!trimmed.startsWith("{")) return trimmed;
    try {
      const obj = JSON.parse(trimmed);
      const parts: string[] = [];
      if (obj.notes) parts.push(String(obj.notes));
      if (obj.demoNotes && obj.demoNotes !== obj.notes) parts.push(String(obj.demoNotes));
      if (obj.demoFeedback) parts.push(`Feedback: ${obj.demoFeedback}`);
      if (obj.lostRemarks) parts.push(`Lost Reason: ${obj.lostRemarks}`);
      if (obj.contactBackDate) parts.push(`Follow-up: ${formatDateTime(obj.contactBackDate)}`);
      if (parts.length > 0) return parts.join(" • ");
      return trimmed;
    } catch {
      return trimmed;
    }
  };

  // Edit timeline / task log state (Level 2 Manager & Level 3 Super Admin)
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editLogDisposition, setEditLogDisposition] = useState("");
  const [editLogRemark, setEditLogRemark] = useState("");
  const [editLogScheduledTime, setEditLogScheduledTime] = useState("");
  const [editLogCallTime, setEditLogCallTime] = useState("");
  const [savingEditLog, setSavingEditLog] = useState(false);

  const startEditingItem = (opts: {
    id: string;
    disposition?: string;
    remark?: string | null;
    scheduledTime?: string | null;
    callTime?: string | null;
  }) => {
    setConfirmDeleteLogId(null);
    setEditingItemId(opts.id);
    setEditLogDisposition(opts.disposition || "");
    setEditLogRemark(opts.remark || "");
    setEditLogScheduledTime(isoToLocalInput(opts.scheduledTime));
    setEditLogCallTime(isoToLocalInput(opts.callTime));
  };

  const handleSaveEditedLog = async (payload: {
    callLogIds?: string[];
    stageHistoryIds?: string[];
    taskIds?: string[];
    includeDisposition?: boolean;
    includeCallTime?: boolean;
  }) => {
    setSavingEditLog(true);
    try {
      const body: Record<string, any> = {
        callLogIds: payload.callLogIds || [],
        stageHistoryIds: payload.stageHistoryIds || [],
        taskIds: payload.taskIds || [],
        remark: editLogRemark,
        scheduledTime: editLogScheduledTime ? toUtcIsoString(editLogScheduledTime) : null,
      };
      if (payload.includeDisposition && editLogDisposition) {
        body.disposition = editLogDisposition;
      }
      if (payload.includeCallTime && editLogCallTime) {
        body.callTimestamp = toUtcIsoString(editLogCallTime);
      }

      const res = await fetch(`/api/leads/${leadId}/timeline/edit`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update log entry");
      }
      toast.success("Log updated & synced across Agenda and Reports ✅");
      setEditingItemId(null);
      queryClient.invalidateQueries({ queryKey: ["lead-detail", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      queryClient.invalidateQueries({ queryKey: ["agenda"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["call-logs"] });
      queryClient.invalidateQueries({ queryKey: ["eod-reports"] });
      onLeadUpdated?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to update log");
    } finally {
      setSavingEditLog(false);
    }
  };

  const handleDeleteTimelineItem = async (item: {
    id: string;
    sourceRefs: {
      callLogIds: string[];
      stageHistoryIds: string[];
      revertTaskIds: string[];
      deleteTaskIds: string[];
      dealIds: string[];
      isDemoDone: boolean;
    };
  }) => {
    setDeletingLogId(item.id);
    try {
      const res = await fetch(`/api/leads/${leadId}/timeline/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.sourceRefs),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete log entry");
      }
      toast.success("Activity log deleted & reports updated");
      setConfirmDeleteLogId(null);
      queryClient.invalidateQueries({ queryKey: ["lead-detail", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["call-logs"] });
      queryClient.invalidateQueries({ queryKey: ["eod-reports"] });
      onLeadUpdated?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete log entry");
    } finally {
      setDeletingLogId(null);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setDeletingTaskId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete follow-up/demo");
      toast.success("Scheduled task deleted & reports updated");
      setConfirmDeleteTaskId(null);
      queryClient.invalidateQueries({ queryKey: ["lead-detail", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      queryClient.invalidateQueries({ queryKey: ["agenda"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["eod-reports"] });
      onLeadUpdated?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete task");
    } finally {
      setDeletingTaskId(null);
    }
  };

  const handleDeleteDeal = async (dealId: string) => {
    setDeletingDealId(dealId);
    try {
      const res = await fetch(`/api/deals/${dealId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete deal");
      toast.success("Deal deleted & pipeline updated");
      setConfirmDeleteDealId(null);
      queryClient.invalidateQueries({ queryKey: ["lead-detail", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      queryClient.invalidateQueries({ queryKey: ["pipeline"] });
      queryClient.invalidateQueries({ queryKey: ["deals"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["eod-reports"] });
      onLeadUpdated?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete deal");
    } finally {
      setDeletingDealId(null);
    }
  };

  const handleDeleteLead = async () => {
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete lead");
      }
      toast.success("Lead permanently deleted ✅");
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      onLeadUpdated?.();
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete lead");
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const { data, isLoading } = useQuery({
    queryKey: ["lead-detail", leadId],
    queryFn: async () => {
      const res = await fetch(`/api/leads/${leadId}`);
      if (!res.ok) throw new Error("Failed to fetch lead details");
      return res.json();
    },
  });

  const { data: teamData } = useQuery({
    queryKey: ["team-reps"],
    queryFn: async () => {
      const res = await fetch("/api/team");
      if (!res.ok) return { users: [] };
      return res.json();
    },
    enabled: canAssign,
  });

  const teamReps = (teamData?.users || []).filter(
    (u: { id: string; role: string; isActive?: boolean }) =>
      ["sales_rep", "sales_manager", "super_admin"].includes(u.role) && u.isActive !== false
  );

  const lead = data?.lead;

  // Edit lead info state
  const [isEditingInfo, setIsEditingInfo] = useState(false);
  const [editContactName, setEditContactName] = useState("");
  const [editCompanyName, setEditCompanyName] = useState("");
  const [editVertical, setEditVertical] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editSecondaryPhone, setEditSecondaryPhone] = useState("");
  const [editSecondaryPhoneType, setEditSecondaryPhoneType] = useState<"both" | "call" | "whatsapp">("both");
  const [editServices, setEditServices] = useState<string[]>([]);
  const [editLanguages, setEditLanguages] = useState<string[]>([]);
  const [editAssignedRepId, setEditAssignedRepId] = useState("");
  const [savingInfo, setSavingInfo] = useState(false);
  const [isDialing, setIsDialing] = useState(false);

  async function handlePushToDial(targetPhone?: string) {
    if (!lead) return;
    const dialNumber = targetPhone || lead.phoneNumber;
    setIsDialing(true);
    try {
      const res = await fetch("/api/telephony/push-to-dial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          phoneNumber: dialNumber,
          contactName: lead.contactName,
          companyName: lead.companyName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to trigger Textora Dialer");
        setIsDialing(false);
        return;
      }
      toast.success(`📲 Dial command sent to your paired phone for ${dialNumber}!`);
      setTimeout(() => setIsDialing(false), 5000);
    } catch {
      toast.error("Network error triggering call");
      setIsDialing(false);
    }
  }

  useEffect(() => {
    if (lead) {
      setEditContactName(lead.contactName || "");
      setEditCompanyName(lead.companyName || "");
      setEditVertical(lead.businessVertical || "");
      setEditAddress((lead.customMetadata as any)?.address || "");
      setEditSecondaryPhone((lead.customMetadata as any)?.secondaryPhone || "");
      setEditSecondaryPhoneType((lead.customMetadata as any)?.secondaryPhoneType || "both");
      setEditServices(lead.serviceType ? parseServices(lead.serviceType) : []);
      setEditLanguages(lead.preferredLanguage ? lead.preferredLanguage.split(",").map((s: string) => s.trim()).filter(Boolean) : []);
      setEditAssignedRepId(lead.assignedRep?.id || "");
    }
  }, [lead]);

  // Handle ESC key to close drawer
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Direct reassign mutation for status bar
  const reassignMutation = useMutation({
    mutationFn: async (newRepId: string) => {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignedRepId: newRepId || null }),
      });
      if (!res.ok) throw new Error("Failed to reassign lead");
      return res.json();
    },
    onSuccess: (data) => {
      toast.success("Lead assignment updated ✅");
      queryClient.invalidateQueries({ queryKey: ["lead-detail", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      onLeadUpdated?.();
    },
    onError: () => toast.error("Failed to reassign lead"),
  });

  async function handleSaveInfo(e: React.FormEvent) {
    e.preventDefault();
    setSavingInfo(true);
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactName: editContactName.trim() || null,
          companyName: editCompanyName.trim() || null,
          businessVertical: editVertical.trim() || null,
          address: editAddress.trim() || null,
          secondaryPhone: editSecondaryPhone.replace(/\D/g, "").slice(-10) || null,
          secondaryPhoneType: editSecondaryPhoneType,
          serviceType: editServices.join(", ") || null,
          preferredLanguage: editLanguages.join(", ") || null,
          ...(canAssign ? { assignedRepId: editAssignedRepId || null } : {}),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to update lead");
      }
      toast.success("Lead details updated ✅");
      setIsEditingInfo(false);
      queryClient.invalidateQueries({ queryKey: ["lead-detail", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      onLeadUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update lead details");
    } finally {
      setSavingInfo(false);
    }
  }

  // Status update mutation
  const updateStatusMutation = useMutation({
    mutationFn: async (newStatus: string) => {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error("Failed to update status");
      return res.json();
    },
    onSuccess: (data) => {
      toast.success("Lead status updated");
      queryClient.invalidateQueries({ queryKey: ["lead-detail", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      queryClient.invalidateQueries({ queryKey: ["deals"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      onLeadUpdated?.();
    },
    onError: () => toast.error("Failed to update status"),
  });

  // Manual call/interaction log submission
  async function handleLogInteraction(e: React.FormEvent) {
    e.preventDefault();
    if (!remark.trim()) {
      toast.error("Please provide a note or remark");
      return;
    }
    setSubmittingLog(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/dispose`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disposition,
          isInterested: isInterested || disposition === "Interested",
          remark,
          durationSeconds: 0,
          forceNewLog: true,
          isManualNote: true,
          callTimestamp: activityTimestamp ? toUtcIsoString(activityTimestamp) : undefined,
          historicalSync: Boolean(activityTimestamp),
          callbackDatetime: callbackDatetime ? toUtcIsoString(callbackDatetime) : undefined,
          demoDatetime: demoDatetime ? toUtcIsoString(demoDatetime) : undefined,
          decisionMakerName: decisionMakerName || undefined,
          meetingLink: meetingLink || undefined,
        }),
      });
      if (!res.ok) throw new Error("Failed to record activity");
      toast.success(
        disposition === "Callback"
          ? "Callback follow-up scheduled ✅"
          : disposition === "Demo Scheduled"
          ? "Demo reminder scheduled ✅"
          : "Activity logged to timeline ✅"
      );
      setRemark("");
      setIsInterested(false);
      setDisposition("Connected");
      setCallbackDatetime("");
      setDemoDatetime("");
      setActivityTimestamp("");
      setDecisionMakerName("");
      setMeetingLink("");
      setShowLogNote(false);
      queryClient.invalidateQueries({ queryKey: ["lead-detail", leadId] });
      queryClient.invalidateQueries({ queryKey: ["leads-directory"] });
      queryClient.invalidateQueries({ queryKey: ["agenda"] });
      queryClient.invalidateQueries({ queryKey: ["deals"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
      queryClient.invalidateQueries({ queryKey: ["eod-reports"] });
      onLeadUpdated?.();
    } catch {
      toast.error("Failed to record interaction");
    } finally {
      setSubmittingLog(false);
    }
  }

  if (isLoading || !lead) {
    return (
      <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
        <div className="bg-[var(--bg-surface-1)] rounded-2xl p-8 max-w-sm w-full text-center shadow-2xl">
          <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-[var(--text-muted)] font-medium">Loading lead dossier...</p>
        </div>
      </div>
    );
  }

  const telLink = buildTelLink(lead.phoneNumber);
  const waLink = buildWALink(lead.phoneNumber, {
    repName: userName,
    repEmail: userEmail,
    repPhone: userPhone,
    contactName: lead.contactName,
  });

  // Construct unified lifecycle stages and interaction history
  const timelineItems = (() => {
    if (!lead) return [];
    const items: Array<{
      id: string;
      type: "demo_scheduled" | "demo_done" | "callback" | "deal_stage" | "status_change" | "call";
      badge: string;
      badgeColor: string;
      iconColor: string;
      timestamp: string;
      title: string;
      repName?: string;
      notes?: string | null;
      recordingUrl?: string | null;
      durationSeconds?: number;
      meetingLink?: string | null;
      scheduledTime?: string | null;
      logSource?: string | null;
      isInterested?: boolean;
      sourceRefs: {
        callLogIds: string[];
        stageHistoryIds: string[];
        revertTaskIds: string[];
        deleteTaskIds: string[];
        dealIds: string[];
        isDemoDone: boolean;
      };
    }> = [];

    // 1. Stage History records (from persistent lead_stage_history table)
    if (Array.isArray(lead.stageHistory)) {
      lead.stageHistory.forEach((h: any) => {
        let badgeColor = "bg-purple-100 text-purple-800 border-purple-200";
        let iconColor = "bg-purple-600 ring-purple-100";
        let type: any = "status_change";

        if (h.stageName === "Demo Scheduled") {
          type = "demo_scheduled";
          badgeColor = "bg-purple-100 text-purple-800 border-purple-200";
          iconColor = "bg-purple-600 ring-purple-100";
        } else if (h.stageName === "Demo Done" || h.stageName === "Demo Completed") {
          type = "demo_done";
          badgeColor = "bg-emerald-100 text-emerald-800 border-emerald-200";
          iconColor = "bg-[var(--accent)] ring-emerald-100";
        } else if (h.stageName === "Callback Requested" || h.stageName === "Callback") {
          type = "callback";
          badgeColor = "bg-blue-100 text-blue-800 border-blue-200";
          iconColor = "bg-blue-600 ring-blue-100";
        } else if (h.stageName.includes("Our Service")) {
          type = "status_change";
          badgeColor = "bg-emerald-100 text-emerald-800 border-emerald-200";
          iconColor = "bg-[var(--accent)] ring-emerald-100";
        } else if (h.stageName.includes("Other Company") || h.stageName.includes("Competitor")) {
          type = "status_change";
          badgeColor = "bg-orange-100 text-orange-800 border-orange-200";
          iconColor = "bg-orange-600 ring-orange-100";
        }

        const meta = typeof h.metadata === "object" ? h.metadata : {};
        items.push({
          id: `stage-${h.id}`,
          type,
          badge: h.stageName,
          badgeColor,
          iconColor,
          timestamp: h.createdAt,
          title: h.stageName,
          repName: h.rep?.fullName || "Representative",
          notes: h.notes,
          meetingLink: meta?.meetingLink || null,
          scheduledTime: meta?.demoDatetime || meta?.callbackDatetime || meta?.retryTime || meta?.scheduledTime || meta?.demoDate || null,
          isInterested: Boolean(meta?.isInterested),
          sourceRefs: {
            callLogIds: [],
            stageHistoryIds: [h.id],
            revertTaskIds: [],
            deleteTaskIds: [],
            dealIds: [],
            isDemoDone: h.stageName === "Demo Done" || h.stageName === "Demo Completed",
          },
        });
      });
    }

    // 2. Demo & Callback tasks from scheduled_tasks
    if (Array.isArray(lead.tasks)) {
      lead.tasks.forEach((t: any) => {
        if (t.taskType === "product_demo") {
          // Demo Scheduled event
          items.push({
            id: `task-sched-${t.id}`,
            type: "demo_scheduled",
            badge: "Demo Scheduled",
            badgeColor: "bg-purple-100 text-purple-800 border-purple-200",
            iconColor: "bg-purple-600 ring-purple-100",
            timestamp: t.createdAt || t.scheduledTime,
            title: "Product Demo Scheduled",
            repName: t.rep?.fullName,
            notes: t.notes,
            meetingLink: t.meetingLink,
            scheduledTime: t.scheduledTime,
            sourceRefs: {
              callLogIds: [],
              stageHistoryIds: [],
              revertTaskIds: [],
              deleteTaskIds: [t.id],
              dealIds: [],
              isDemoDone: false,
            },
          });

          // If completed, Demo Done event
          if (t.status === "completed") {
            items.push({
              id: `task-done-${t.id}`,
              type: "demo_done",
              badge: "Demo Completed",
              badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-200",
              iconColor: "bg-[var(--accent)] ring-emerald-100",
              timestamp: t.updatedAt || t.createdAt,
              title: "Product Demo Completed",
              repName: t.rep?.fullName,
              notes: t.notes || "Product demo conducted and completed.",
              sourceRefs: {
                callLogIds: [],
                stageHistoryIds: [],
                revertTaskIds: [t.id],
                deleteTaskIds: [],
                dealIds: [],
                isDemoDone: true,
              },
            });
          }
        } else if (t.taskType === "callback") {
          items.push({
            id: `task-cb-${t.id}`,
            type: "callback",
            badge: "Callback Scheduled",
            badgeColor: "bg-blue-100 text-blue-800 border-blue-200",
            iconColor: "bg-blue-600 ring-blue-100",
            timestamp: t.createdAt || t.scheduledTime,
            title: "Callback Scheduled",
            repName: t.rep?.fullName,
            notes: t.notes,
            scheduledTime: t.scheduledTime,
            sourceRefs: {
              callLogIds: [],
              stageHistoryIds: [],
              revertTaskIds: [],
              deleteTaskIds: [t.id],
              dealIds: [],
              isDemoDone: false,
            },
          });
        }
      });
    }

    // 3. Deals pipeline progression
    if (Array.isArray(lead.deals)) {
      lead.deals.forEach((d: any) => {
        if (d.stage !== "demo_scheduled" && d.stage !== "demo_done") {
          const stageLabel = d.stage.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());
          let badgeColor = "bg-indigo-100 text-indigo-800 border-indigo-200";
          let iconColor = "bg-indigo-600 ring-indigo-100";
          if (d.stage === "closed_won") {
            badgeColor = "bg-emerald-100 text-emerald-800 border-emerald-200";
            iconColor = "bg-[var(--accent)] ring-emerald-100";
          } else if (d.stage === "closed_lost") {
            badgeColor = "bg-rose-100 text-rose-800 border-rose-200";
            iconColor = "bg-rose-600 ring-rose-100";
          }
          items.push({
            id: `deal-${d.id}`,
            type: "deal_stage",
            badge: `Deal: ${stageLabel}`,
            badgeColor,
            iconColor,
            timestamp: d.updatedAt || d.createdAt,
            title: `Deal Stage: ${stageLabel}`,
            repName: d.repFullName || d.rep?.fullName,
            notes: formatClosingNotes(d.closingNotes) || `${d.serviceType} (${d.quantity} credits / units)`,
            sourceRefs: {
              callLogIds: [],
              stageHistoryIds: [],
              revertTaskIds: [],
              deleteTaskIds: [],
              dealIds: [d.id],
              isDemoDone: false,
            },
          });
        }
      });
    }

    // 4. Call logs
    if (Array.isArray(lead.callLogs)) {
      lead.callLogs.forEach((log: any) => {
        let badgeColor = "bg-[var(--bg-surface-2)] text-[var(--text-primary)] border-[var(--border-hairline)]";
        let iconColor = "bg-[var(--accent)] ring-emerald-100";
        let type: any = "call";

        if (log.disposition === "Demo Scheduled") {
          type = "demo_scheduled";
          badgeColor = "bg-purple-100 text-purple-800 border-purple-200";
          iconColor = "bg-purple-600 ring-purple-100";
        } else if (log.disposition === "Demo Done" || log.disposition === "Demo Completed") {
          type = "demo_done";
          badgeColor = "bg-emerald-100 text-emerald-800 border-emerald-200";
          iconColor = "bg-[var(--accent)] ring-emerald-100";
        } else if (log.disposition === "Already Using Our Service") {
          type = "status_change";
          badgeColor = "bg-emerald-100 text-emerald-800 border-emerald-200";
          iconColor = "bg-[var(--accent)] ring-emerald-100";
        } else if (log.disposition.includes("Other") || log.disposition.includes("Purchased")) {
          type = "status_change";
          badgeColor = "bg-orange-100 text-orange-800 border-orange-200";
          iconColor = "bg-orange-600 ring-orange-100";
        } else if (log.disposition === "RNR") {
          badgeColor = "bg-amber-100 text-amber-800 border-amber-200";
          iconColor = "bg-amber-600 ring-amber-100";
        } else if (log.disposition === "Interested") {
          badgeColor = "bg-orange-100 text-orange-800 border-orange-200";
          iconColor = "bg-orange-600 ring-orange-100";
        }

        items.push({
          id: `call-${log.id}`,
          type,
          badge: log.disposition,
          badgeColor,
          iconColor,
          timestamp: log.callTimestamp,
          title: log.disposition,
          repName: log.rep?.fullName || "System",
          notes: log.remark,
          durationSeconds: log.durationSeconds,
          recordingUrl: log.recordingUrl,
          logSource: log.logSource,
          isInterested: Boolean(log.isInterested),
          sourceRefs: {
            callLogIds: [log.id],
            stageHistoryIds: [],
            revertTaskIds: [],
            deleteTaskIds: [],
            dealIds: [],
            isDemoDone: log.disposition === "Demo Done" || log.disposition === "Demo Completed",
          },
        });
      });
    }

    // Helper to normalize dispositions and stage names into canonical keys
    const normalizeStage = (name: string) => {
      const s = (name || "").toLowerCase().trim();
      if (s.includes("rnr") || s.includes("ringing") || s.includes("no response") || s.includes("no answer")) return "rnr";
      if (s.includes("demo scheduled") || s.includes("product_demo")) return "demo_scheduled";
      if (s.includes("demo done") || s.includes("demo completed")) return "demo_done";
      if (s.includes("callback")) return "callback";
      if (s.includes("other company") || s.includes("other service") || s.includes("purchased") || s.includes("competitor")) return "already_purchased";
      if (s.includes("our service") || s.includes("already using")) return "already_using";
      if (s.includes("not interested")) return "not_interested";
      if (s.includes("future requirement") || s.includes("future")) return "future_requirement";
      if (s.includes("invalid")) return "invalid";
      if (s.includes("connected")) return "connected";
      return s;
    };

    // Sort descending by timestamp first (latest interactions first)
    items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    // Deduplicate and unify companion records (e.g. call log and stage transition created for the same interaction)
    const deduped: typeof items = [];

    items.forEach((item) => {
      const itemTime = new Date(item.timestamp).getTime();
      const itemStage = normalizeStage(item.badge);
      const itemNotes = (item.notes || "").trim().toLowerCase();

      // Look for an existing companion record created simultaneously (within 5 seconds) for the exact same event
      const matchIndex = deduped.findIndex((prev) => {
        const prevTime = new Date(prev.timestamp).getTime();
        const timeDiff = Math.abs(prevTime - itemTime);
        if (timeDiff > 5 * 1000) return false; // Distinct events: keep separate

        const prevStage = normalizeStage(prev.badge);
        const prevNotes = (prev.notes || "").trim().toLowerCase();

        // Condition 1: Same stage/disposition within 5 seconds (companion records)
        if (prevStage === itemStage && prevStage !== "") return true;

        // Condition 2: Identical notes within 5 seconds
        if (prevNotes !== "" && prevNotes === itemNotes) return true;

        return false;
      });

      if (matchIndex >= 0) {
        const prev = deduped[matchIndex];

        // Merge attributes to keep the richest information from both records
        if (item.type === "call" || prev.type === "call") {
          prev.type = "call"; // Ensure phone icon and talk time are rendered
          if (item.type === "call" && item.badge) {
            prev.badge = item.badge;
            prev.badgeColor = item.badgeColor;
            prev.iconColor = item.iconColor;
          }
        }

        // Keep the more descriptive badge name
        if (item.badge && item.badge.length > prev.badge.length) {
          prev.badge = item.badge;
          prev.badgeColor = item.badgeColor;
          prev.iconColor = item.iconColor;
        }

        // Merge call duration & audio recording
        prev.durationSeconds = Math.max(prev.durationSeconds || 0, item.durationSeconds || 0);
        if (!prev.recordingUrl && item.recordingUrl) prev.recordingUrl = item.recordingUrl;

        // Merge tasks / meeting details
        if (!prev.meetingLink && item.meetingLink) prev.meetingLink = item.meetingLink;
        if (!prev.scheduledTime && item.scheduledTime) prev.scheduledTime = item.scheduledTime;

        // Merge notes (prefer non-empty)
        if ((!prev.notes || prev.notes.trim() === "" || prev.notes === "na") && item.notes && item.notes.trim() !== "") {
          prev.notes = item.notes;
        }

        // Merge rep name (prefer human rep name over System)
        if ((!prev.repName || prev.repName === "System" || prev.repName === "Representative") && item.repName) {
          prev.repName = item.repName;
        }

        // Prefer earlier timestamp if one is a call from earlier in the session
        if (item.type === "call" && itemTime < new Date(prev.timestamp).getTime()) {
          prev.timestamp = item.timestamp;
        }

        // Merge sourceRefs so deleting this merged card removes all companion records
        prev.sourceRefs = {
          callLogIds: Array.from(new Set([...prev.sourceRefs.callLogIds, ...item.sourceRefs.callLogIds])),
          stageHistoryIds: Array.from(new Set([...prev.sourceRefs.stageHistoryIds, ...item.sourceRefs.stageHistoryIds])),
          revertTaskIds: Array.from(new Set([...prev.sourceRefs.revertTaskIds, ...item.sourceRefs.revertTaskIds])),
          deleteTaskIds: Array.from(new Set([...prev.sourceRefs.deleteTaskIds, ...item.sourceRefs.deleteTaskIds])),
          dealIds: Array.from(new Set([...prev.sourceRefs.dealIds, ...item.sourceRefs.dealIds])),
          isDemoDone: prev.sourceRefs.isDemoDone || item.sourceRefs.isDemoDone,
        };
      } else {
        deduped.push({
          ...item,
          sourceRefs: {
            callLogIds: [...item.sourceRefs.callLogIds],
            stageHistoryIds: [...item.sourceRefs.stageHistoryIds],
            revertTaskIds: [...item.sourceRefs.revertTaskIds],
            deleteTaskIds: [...item.sourceRefs.deleteTaskIds],
            dealIds: [...item.sourceRefs.dealIds],
            isDemoDone: item.sourceRefs.isDemoDone,
          },
        });
      }
    });

    return deduped;
  })();

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex justify-end backdrop-blur-xs transition-opacity animate-in fade-in duration-200">
      <div className="bg-[var(--bg-surface-1)] w-full max-w-2xl h-full shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-300">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 sm:px-6 py-4 shrink-0 border-b border-slate-800">
          {/* Top Utility Bar: Close Button on LEFT */}
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800/80">
            {/* LEFT: Close Lead Button (Salesforce / HubSpot / Linear pattern) */}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 transition shadow-xs group"
              title="Close panel (Esc)"
              aria-label="Close lead dossier"
            >
              <ArrowLeft className="w-4 h-4 text-[var(--text-muted)] group-hover:text-white transition-transform group-hover:-translate-x-0.5" />
              <span>Close Lead</span>
              <kbd className="hidden sm:inline-block text-[10px] bg-slate-950/80 text-[var(--text-muted)] px-1.5 py-0.2 rounded border border-slate-700 ml-1">
                ESC
              </kbd>
            </button>

            {/* RIGHT: Quick action buttons */}
            <div className="flex items-center gap-2">
              {isLevel3Admin && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-rose-300 hover:text-white bg-rose-950/40 hover:bg-rose-700/80 px-2.5 py-1.5 rounded-lg border border-rose-800/80 transition cursor-pointer"
                  title="Permanently Delete Lead (Level 3 Super Admin only)"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                  <span>Delete Lead</span>
                </button>
              )}
              {canEditLogs && (
                <button
                  type="button"
                  onClick={() => setShowTransferBox((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs text-amber-200 hover:text-white bg-amber-950/60 hover:bg-amber-900/80 px-2.5 py-1.5 rounded-lg border border-amber-700/60 transition cursor-pointer"
                  title="Transfer Lead to another rep with full history (Level 2 & 3)"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 text-amber-400" />
                  <span>{showTransferBox ? "Cancel Transfer" : "Transfer"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsEditingInfo(!isEditingInfo)}
                className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 px-2.5 py-1.5 rounded-lg border border-slate-700/80 transition"
                title="Edit Lead Information"
              >
                <Edit3 className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isEditingInfo ? "Cancel Edit" : "Edit Info"}</span>
              </button>
            </div>
          </div>

          {/* Lead Information */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                {lead.businessVertical || "Unspecified Vertical"}
              </span>
              {lead.serviceType &&
                parseServices(lead.serviceType).map((st) => (
                  <span
                    key={st}
                    className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 flex items-center gap-1"
                  >
                    <Tag className="w-3 h-3 text-emerald-400" />
                    {st}
                  </span>
                ))}
              {lead.preferredLanguage ? (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-900/60 text-indigo-200 border border-indigo-700/60 font-medium flex items-center gap-1.5">
                  <Languages className="w-3 h-3 text-indigo-400" />
                  <span>Customer Lang:</span>
                  <strong>{formatLanguageLabels(lead.preferredLanguage) || lead.preferredLanguage}</strong>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingInfo(true)}
                  className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-[var(--text-muted)] border border-slate-700 hover:text-emerald-400 transition flex items-center gap-1"
                >
                  <Languages className="w-3 h-3" />
                  + Set Customer Lang
                </button>
              )}
            </div>

            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              {lead.companyName || "Personal Contact"}
            </h2>

            {lead.contactName ? (
              <p className="text-slate-300 text-sm flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                {lead.contactName}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingInfo(true)}
                className="text-xs text-emerald-400 hover:underline flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                Add contact person name
              </button>
            )}
          </div>

          {/* Quick Call & WhatsApp CTA buttons */}
          <div className="flex items-center gap-3 mt-4 pt-4 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => handlePushToDial()}
              disabled={isDialing}
              className="flex-1 flex items-center justify-center gap-2 bg-[#00c853] hover:bg-[#00b248] text-white font-semibold py-2.5 px-4 rounded-xl text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
              title="Dispatches call directly to your paired Textora Dialer mobile phone"
            >
              <Smartphone className="w-4 h-4" />
              <span>
                {isDialing
                  ? "Calling on Phone..."
                  : `Call via Textora Dialer (${lead.phoneNumber})`}
              </span>
            </button>
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 flex items-center justify-center gap-2 bg-[#00b87c] hover:bg-[#00a36c] text-white font-semibold py-2.5 px-4 rounded-xl text-sm transition shadow-sm"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp Pitch
            </a>
          </div>

          {/* Secondary / Alternate Call & WhatsApp Number */}
          {(lead.customMetadata as any)?.secondaryPhone && (
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <Phone className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-semibold text-white">
                  2nd Number: {(lead.customMetadata as any).secondaryPhone}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                  {(lead.customMetadata as any).secondaryPhoneType === "call"
                    ? "Call Only"
                    : (lead.customMetadata as any).secondaryPhoneType === "whatsapp"
                    ? "WhatsApp Only"
                    : "Call & WA"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {(lead.customMetadata as any).secondaryPhoneType !== "whatsapp" && (
                  <button
                    type="button"
                    onClick={() => handlePushToDial((lead.customMetadata as any).secondaryPhone)}
                    disabled={isDialing}
                    className="px-2.5 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold flex items-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    <Smartphone className="w-3 h-3" />
                    Call 2nd
                  </button>
                )}
                {(lead.customMetadata as any).secondaryPhoneType !== "call" && (
                  <a
                    href={buildWALink((lead.customMetadata as any).secondaryPhone, WA_PITCH)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold flex items-center gap-1 transition"
                  >
                    <MessageCircle className="w-3 h-3" />
                    WA 2nd
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Content Below Header (Edit Info Form, Status Bar, Tabs & History) */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
        {canEditLogs && showTransferBox && (
          <form
            onSubmit={handleTransferLead}
            className="bg-amber-50/95 border-b border-amber-200 p-4 space-y-2.5 shrink-0"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                <ArrowRightLeft className="w-3.5 h-3.5 text-amber-700" />
                Transfer Lead With Full History (Level 2 &amp; 3)
              </p>
              <button
                type="button"
                onClick={() => setShowTransferBox(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={transferTargetRepId}
                onChange={(e) => setTransferTargetRepId(e.target.value)}
                required
                className="text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-amber-300 rounded-lg outline-none focus:ring-2 focus:ring-amber-500 text-[var(--text-primary)]"
              >
                <option value="">Select target representative...</option>
                {transferReps.map((rep) => {
                  const langMeta = getLanguageMeta(rep.language);
                  const roleLabel =
                    rep.role === "super_admin"
                      ? "Admin"
                      : rep.role === "sales_manager"
                      ? "Manager"
                      : "Rep";
                  return (
                    <option key={rep.id} value={rep.id}>
                      {rep.fullName} ({roleLabel}) {langMeta ? `• ${langMeta.flag} ${langMeta.label}` : ""}
                    </option>
                  );
                })}
              </select>
              <input
                type="text"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="Reason (e.g. Customer speaks Tamil)"
                className="text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-amber-300 rounded-lg outline-none focus:ring-2 focus:ring-amber-500 text-[var(--text-primary)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTransferBox(false)}
                className="px-3 py-1.5 text-xs text-[var(--text-secondary)] font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isTransferring || !transferTargetRepId}
                className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {isTransferring ? "Transferring..." : "Confirm Transfer"}
              </button>
            </div>
          </form>
        )}
        {/* Inline Edit Form if isEditingInfo is true */}
        {isEditingInfo && (
          <form
            onSubmit={handleSaveInfo}
            className="bg-emerald-50/90 border-b border-emerald-200 p-4 space-y-3 shrink-0 animate-in fade-in duration-150"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                Edit Lead Details (Representative Entry)
              </p>
              <button
                type="button"
                onClick={() => setIsEditingInfo(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-0.5">
                  Contact Person Name
                </label>
                <input
                  type="text"
                  value={editContactName}
                  onChange={(e) => setEditContactName(e.target.value)}
                  placeholder="e.g. Dr. Rakesh Sharma"
                  className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-0.5">
                  Company / Organization Name
                </label>
                <input
                  type="text"
                  value={editCompanyName}
                  onChange={(e) => setEditCompanyName(e.target.value)}
                  placeholder="e.g. Apex Diagnostic Center"
                  className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-0.5">
                  Industry Vertical
                </label>
                <input
                  type="text"
                  value={editVertical}
                  onChange={(e) => setEditVertical(e.target.value)}
                  placeholder="e.g. Pathlab, Real Estate, Gym"
                  className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-0.5">
                  Address / City
                </label>
                <input
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  placeholder="e.g. Indiranagar, Bangalore"
                  className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-0.5">
                  Alternate / 2nd Number (Call or WhatsApp)
                </label>
                <input
                  type="tel"
                  value={editSecondaryPhone}
                  onChange={(e) => setEditSecondaryPhone(e.target.value)}
                  placeholder="10-digit alternate number"
                  className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-0.5">
                  2nd Number Usage
                </label>
                <select
                  value={editSecondaryPhoneType}
                  onChange={(e) => setEditSecondaryPhoneType(e.target.value as "both" | "call" | "whatsapp")}
                  className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)]"
                >
                  <option value="both">Call &amp; WhatsApp</option>
                  <option value="call">Call Only</option>
                  <option value="whatsapp">WhatsApp Only</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <MultiServiceSelect
                  selectedServices={editServices}
                  onChange={setEditServices}
                  label="Interested Services (Multiple Selection)"
                  placeholder="+ Add interested service..."
                />
              </div>

              <div className="sm:col-span-2">
                <MultiLanguageSelect
                  selectedLanguages={editLanguages}
                  onChange={setEditLanguages}
                  label="Customer Preferred Languages (Multiple Selection)"
                  placeholder="+ Add preferred language..."
                />
              </div>

              {canAssign && (
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="text-xs font-medium text-[var(--text-secondary)] block">
                      Assigned Representative
                    </label>
                    {editLanguages.length > 0 && (
                      <span className="text-[10px] text-emerald-700 font-semibold">
                        Matching reps marked ⭐
                      </span>
                    )}
                  </div>
                  <select
                    value={editAssignedRepId}
                    onChange={(e) => setEditAssignedRepId(e.target.value)}
                    className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)]"
                  >
                    <option value="">Unassigned Pool</option>
                    {teamReps.map((rep: { id: string; fullName: string; role?: string; language?: string }) => {
                      const repLanguagesLabel = formatLanguageLabels(rep.language);
                      const isMatch = hasLanguageMatch(rep.language, editLanguages.join(", "));
                      const roleTag = rep.role === "sales_manager" ? "Manager" : rep.role === "super_admin" ? "Admin" : "Rep";
                      const isSelf = rep.id === userId;
                      return (
                        <option key={rep.id} value={rep.id}>
                          {isSelf ? `⭐ ${rep.fullName} (${roleTag} • You)` : `${rep.fullName} (${roleTag})`} {repLanguagesLabel ? `(${repLanguagesLabel})` : ""} {isMatch ? "⭐ [Language Match]" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsEditingInfo(false)}
                className="px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingInfo}
                className="px-3 py-1.5 text-xs font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white rounded-lg transition disabled:opacity-50 flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {savingInfo ? "Saving..." : "Save Details"}
              </button>
            </div>
          </form>
        )}

        {/* Status Bar & Assigned Info */}
        <div className="bg-[var(--bg-surface-2)] border-b border-[var(--border-hairline)] px-6 py-2.5 space-y-2 text-xs">
          {/* Row 1: Status & RNR Counter */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-[var(--text-muted)] font-medium">Status:</span>
              <select
                value={lead.status}
                onChange={(e) => updateStatusMutation.mutate(e.target.value)}
                className="px-2.5 py-1 rounded-lg font-semibold bg-[var(--bg-surface-1)] border border-gray-300 text-[var(--text-primary)] focus:ring-2 focus:ring-[var(--accent)] cursor-pointer text-xs shadow-2xs"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] text-xs shadow-2xs">
              <span className="text-[var(--text-muted)] font-medium">RNR:</span>
              <span className={`font-bold ${lead.rnrCount >= 3 ? "text-red-600" : lead.rnrCount > 0 ? "text-amber-600" : "text-[var(--text-secondary)]"}`}>
                {lead.rnrCount} attempt{lead.rnrCount === 1 ? "" : "s"}
              </span>
            </div>
          </div>

          {/* Row 2: Current Assignee & Assignment Timestamp */}
          <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-[var(--border-hairline)]">
            {canAssign ? (
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="text-[var(--text-muted)] font-medium shrink-0">Assignee:</span>
                <select
                  value={lead.assignedRep?.id || ""}
                  onChange={(e) => reassignMutation.mutate(e.target.value)}
                  disabled={reassignMutation.isPending}
                  className="px-2 py-1 rounded-lg font-semibold bg-[var(--bg-surface-1)] border border-gray-300 text-[var(--text-primary)] text-xs focus:ring-2 focus:ring-[var(--accent)] cursor-pointer max-w-[210px] truncate shadow-2xs"
                >
                  <option value="">Unassigned</option>
                  {teamReps.map((rep: { id: string; fullName: string; role?: string; language?: string }) => {
                    const repLangMeta = getLanguageMeta(rep.language);
                    const roleTag = rep.role === "sales_manager" ? "Manager" : rep.role === "super_admin" ? "Admin" : "Rep";
                    const isSelf = rep.id === userId;
                    return (
                      <option key={rep.id} value={rep.id}>
                        {isSelf ? `⭐ ${rep.fullName} (${roleTag} • You)` : `${rep.fullName} (${roleTag})`} {repLangMeta ? `(${repLangMeta.flag} ${repLangMeta.label})` : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[var(--text-muted)] font-medium">Assignee:</span>
                <span className="font-semibold text-[var(--text-primary)] truncate">
                  {lead.assignedRep?.fullName || "Unassigned"}
                </span>
              </div>
            )}

            {lead.assignedAt && lead.assignedRep && (
              <div className="text-[11px] text-[var(--text-muted)] font-medium shrink-0 flex items-center gap-1">
                <Clock className="w-3 h-3 text-[var(--text-muted)]" />
                <span>Assigned: {formatDateTime(lead.assignedAt)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-[var(--border-hairline)] px-6 bg-[var(--bg-surface-1)] gap-6 sticky top-0 z-10 shrink-0">
          <button
            onClick={() => setActiveTab("timeline")}
            className={cn(
              "py-3 text-sm font-semibold border-b-2 transition flex items-center gap-2",
              activeTab === "timeline"
                ? "border-emerald-600 text-[var(--accent)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            )}
          >
            <Clock className="w-4 h-4" />
            {canAssign ? "Stages & Activity History" : "My Lead History"} ({timelineItems.length})
          </button>
          <button
            onClick={() => setActiveTab("tasks")}
            className={cn(
              "py-3 text-sm font-semibold border-b-2 transition flex items-center gap-2",
              activeTab === "tasks"
                ? "border-emerald-600 text-[var(--accent)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            )}
          >
            <Calendar className="w-4 h-4" />
            Follow-Ups & Demos ({lead.tasks.length})
          </button>
          <button
            onClick={() => setActiveTab("deals")}
            className={cn(
              "py-3 text-sm font-semibold border-b-2 transition flex items-center gap-2",
              activeTab === "deals"
                ? "border-emerald-600 text-[var(--accent)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            )}
          >
            <DollarSign className="w-4 h-4" />
            Deals ({lead.deals.length})
          </button>
        </div>

        {/* Tab Content Area */}
        <div className="p-6 space-y-6">
          {/* TAB 1: Interaction Timeline */}
          {activeTab === "timeline" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)] uppercase tracking-wide">
                    {canAssign ? "Call Logs & Interaction History" : "My Logged Activity History"}
                  </h3>
                  {!canAssign && (
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Displaying only interactions logged by your account.
                    </p>
                  )}
                </div>
                <button
                  onClick={() => setShowLogNote(!showLogNote)}
                  className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {showLogNote ? "Cancel Note" : "Log Activity Note"}
                </button>
              </div>

              {/* Level 2 & 3 Exclusive: First Assigned Origin Banner */}
              {canAssign && (
                <div className="bg-gradient-to-r from-blue-50/90 via-indigo-50/70 to-emerald-50/60 border border-blue-200 rounded-xl p-3.5 flex items-center justify-between text-xs shadow-2xs">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shadow-xs shrink-0">
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-blue-950 uppercase tracking-wider text-[11px]">
                          First Assigned Origin
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100/90 text-blue-700 font-semibold border border-blue-200">
                          Level 2 & 3 Only
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)] mt-0.5">
                        Initially assigned to:{" "}
                        <strong className="text-blue-900 font-bold">
                          {lead.firstAssignedRep?.fullName || "Unassigned initially"}
                        </strong>
                      </p>
                      <p className="text-slate-600 mt-0.5 text-[11px]">
                        Assigned by:{" "}
                        <strong className="text-slate-800 font-semibold">
                          {lead.firstAssignedBy?.fullName ||
                            (lead.firstAssignedRep ? "Not recorded (Legacy)" : "—")}
                        </strong>
                        {lead.assignedBy?.fullName &&
                          lead.firstAssignedBy?.fullName &&
                          lead.assignedBy.fullName !== lead.firstAssignedBy.fullName && (
                            <span className="text-slate-500">
                              {" "}• Reassigned by{" "}
                              <strong className="text-slate-700">{lead.assignedBy.fullName}</strong>
                            </span>
                          )}
                      </p>
                    </div>
                  </div>
                  {lead.firstAssignedAt && (
                    <div className="text-right text-[11px] text-[var(--text-muted)]">
                      <span className="block text-[10px] text-[var(--text-muted)]">Assigned On</span>
                      <span className="font-semibold text-[var(--text-secondary)]">{formatDateTime(lead.firstAssignedAt)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Inline Quick Log Form */}
              {showLogNote && (
                <form
                  onSubmit={handleLogInteraction}
                  className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 space-y-3 animate-in fade-in duration-150"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-[var(--text-secondary)]">
                        Call Disposition:
                      </label>
                      {isInterested && (
                        <span className="text-[11px] text-orange-700 font-medium bg-orange-50 px-2 py-0.5 rounded-full border border-orange-200">
                          🔥 Interested active — optionally pick 1 follow-up
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { value: "Interested", label: "🔥 Interested", compatible: true },
                        { value: "Connected", label: "Connected", compatible: true },
                        { value: "Callback", label: "Callback Requested", compatible: true },
                        { value: "Demo Scheduled", label: "Demo Scheduled", compatible: true },
                        { value: "Demo Done", label: "Demo Done", compatible: true },
                        { value: "Future Requirement", label: "Future Requirement", compatible: true },
                        { value: "Already Purchased or Using Other Company Service", label: "Using Other Service", compatible: true },
                        { value: "Already Using Our Service", label: "Using Our Service", compatible: false },
                        { value: "RNR", label: "RNR", compatible: false },
                        { value: "Not Interested", label: "Not Interested", compatible: false },
                        { value: "Invalid", label: "Invalid Number", compatible: false },
                      ].map((opt) => {
                        const isSelected =
                          opt.value === "Interested"
                            ? isInterested || disposition === "Interested"
                            : disposition === opt.value;

                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              if (opt.value === "Interested") {
                                if (isInterested || disposition === "Interested") {
                                  // Turn off Interested
                                  setIsInterested(false);
                                  if (disposition === "Interested") setDisposition("Connected");
                                } else {
                                  // Turn on Interested; clear incompatible single-select options
                                  setIsInterested(true);
                                  const incompatible = ["RNR", "Not Interested", "Invalid", "Already Using Our Service"];
                                  if (incompatible.includes(disposition) || disposition === "Connected") {
                                    setDisposition("Interested");
                                  }
                                }
                              } else if (!opt.compatible) {
                                // Negative / terminal single-select clears Interested
                                setIsInterested(false);
                                setDisposition(opt.value);
                              } else {
                                // Compatible follow-up option
                                if (isInterested) {
                                  // Toggle the 1 additional option when Interested is selected
                                  setDisposition(disposition === opt.value ? "Interested" : opt.value);
                                } else {
                                  setDisposition(opt.value);
                                }
                              }
                            }}
                            className={cn(
                              "px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer",
                              isSelected
                                ? opt.value === "Interested"
                                  ? "bg-orange-600 text-white border-orange-600 shadow-xs"
                                  : "bg-[var(--accent)] text-white border-emerald-600 shadow-xs"
                                : "bg-[var(--bg-surface-1)] text-[var(--text-secondary)] border-gray-300 hover:bg-[var(--bg-surface-2)]"
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Callback Follow-Up Section */}
                  {disposition === "Callback" && (
                    <div className="bg-white/90 border border-indigo-200/80 rounded-xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-indigo-900 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-indigo-600" />
                          Follow-Up Date & Time
                        </label>
                        <span className="text-[11px] text-[var(--text-muted)] font-normal">
                          (Optional if client hasn&apos;t confirmed)
                        </span>
                      </div>
                      <DateTime12hInput
                        value={callbackDatetime}
                        onChange={setCallbackDatetime}
                      />
                      <p className="text-[11px] text-[var(--text-muted)]">
                        💡 If left blank, this callback will still appear in your Follow-Up agenda and reminders so you won&apos;t miss it.
                      </p>
                    </div>
                  )}

                  {/* Demo Follow-Up Section */}
                  {disposition === "Demo Scheduled" && (
                    <div className="bg-white/90 border border-purple-200/80 rounded-xl p-3.5 space-y-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-semibold text-purple-900 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-purple-600" />
                            Demo Date & Time
                          </label>
                          <span className="text-[11px] text-[var(--text-muted)] font-normal">
                            (Optional if client hasn&apos;t confirmed)
                          </span>
                        </div>
                        <DateTime12hInput
                          value={demoDatetime}
                          onChange={setDemoDatetime}
                        />
                        <p className="text-[11px] text-[var(--text-muted)] mt-1">
                          💡 If left blank, this demo reminder will still appear in your Follow-Up agenda so you won&apos;t miss it.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                            Decision Maker Name (Optional)
                          </label>
                          <input
                            type="text"
                            value={decisionMakerName}
                            onChange={(e) => setDecisionMakerName(e.target.value)}
                            placeholder="e.g. Rajesh Kumar"
                            className="w-full text-xs px-3 py-1.5 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-purple-500 text-[var(--text-primary)]"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                            Meeting Link (Optional)
                          </label>
                          <input
                            type="url"
                            value={meetingLink}
                            onChange={(e) => setMeetingLink(e.target.value)}
                            placeholder="https://meet.google.com/..."
                            className="w-full text-xs px-3 py-1.5 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-purple-500 text-[var(--text-primary)]"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Demo Done Follow-Up Section */}
                  {disposition === "Demo Done" && (
                    <div className="bg-white/90 border border-teal-200/80 rounded-xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-teal-900 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-teal-600" />
                          Post-Demo Follow-Up Date & Time
                        </label>
                        <span className="text-[11px] text-[var(--text-muted)] font-normal">
                          (Optional closing callback)
                        </span>
                      </div>
                      <DateTime12hInput
                        value={callbackDatetime}
                        onChange={setCallbackDatetime}
                      />
                      <p className="text-[11px] text-[var(--text-muted)]">
                        💡 A follow-up task will be added to your Agenda so you never miss calling back to close the deal.
                      </p>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-[var(--text-secondary)]">
                        Actual Activity Date &amp; Time <span className="text-[11px] font-normal text-[var(--text-muted)]">(Optional — leave blank for Now)</span>
                      </label>
                      {activityTimestamp && (
                        <button
                          type="button"
                          onClick={() => setActivityTimestamp("")}
                          className="text-[11px] text-rose-600 hover:underline font-medium"
                        >
                          Reset to Now
                        </button>
                      )}
                    </div>
                    <DateTime12hInput
                      value={activityTimestamp}
                      onChange={setActivityTimestamp}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                      Discussion Notes / Remark <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      value={remark}
                      onChange={(e) => setRemark(e.target.value)}
                      placeholder="Enter discussion notes, objection details, pricing discussed..."
                      rows={2}
                      className="w-full text-xs p-2.5 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg focus:ring-2 focus:ring-[var(--accent)] outline-none resize-none text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowLogNote(false)}
                      className="px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingLog}
                      className="px-3 py-1.5 text-xs font-semibold bg-[var(--accent)] text-white rounded-lg hover:bg-[var(--accent-hover)] transition disabled:opacity-50"
                    >
                      {submittingLog ? "Saving..." : "Save to Timeline"}
                    </button>
                  </div>
                </form>
              )}

              {timelineItems.length === 0 ? (
                <div className="space-y-4">
                  <div className="text-center py-10 text-[var(--text-muted)] bg-[var(--bg-surface-2)] rounded-xl border border-dashed border-[var(--border-hairline)]">
                    <Clock className="w-8 h-8 mx-auto mb-2 opacity-40 text-[var(--text-muted)]" />
                    <p className="text-sm font-medium">
                      {canAssign
                        ? "No stages, calls, or activities logged yet"
                        : "You have not logged any calls or activities for this lead yet"}
                    </p>
                    <p className="text-xs mt-0.5">Use the dialer or &quot;Log Activity Note&quot; above</p>
                  </div>
                  {canAssign && (
                    <div className="relative border-l-2 border-blue-200 ml-3 space-y-5 py-2">
                      <div className="relative pl-6">
                        <div className="absolute -left-1.5 top-1 w-3 h-3 rounded-full bg-blue-600 border-2 border-white ring-2 ring-blue-100" />
                        <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200 flex items-center gap-1">
                              <UserCheck className="w-3 h-3 text-blue-600" />
                              Initial Lead Assignment
                            </span>
                            {lead.firstAssignedAt && (
                              <span className="text-xs text-blue-600 font-medium">
                                {formatDateTime(lead.firstAssignedAt)}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--text-secondary)]">
                            Lead entered CRM from <strong>{lead.source}</strong> and was first assigned to{" "}
                            <strong className="text-blue-900">{lead.firstAssignedRep?.fullName || "Unassigned"}</strong>.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="relative border-l-2 border-[var(--border-hairline)] ml-3 space-y-5 py-2">
                  {timelineItems.map((item) => (
                    <div key={item.id} className="relative pl-6">
                      {/* Timeline dot */}
                      <div className={cn("absolute -left-1.5 top-1.5 w-3 h-3 rounded-full border-2 border-white ring-2", item.iconColor)} />
                      <div className="bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-xl p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={cn("text-xs font-bold px-2.5 py-0.5 rounded-full border shadow-2xs flex items-center gap-1", item.badgeColor)}>
                              {item.type === "demo_scheduled" && <Calendar className="w-3 h-3 text-purple-600" />}
                              {item.type === "demo_done" && <CheckCircle2 className="w-3 h-3 text-[var(--accent)]" />}
                              {item.type === "callback" && <Clock className="w-3 h-3 text-blue-600" />}
                              {item.type === "deal_stage" && <DollarSign className="w-3 h-3 text-indigo-600" />}
                              {item.type === "status_change" && <Tag className="w-3 h-3 text-orange-600" />}
                              {item.type === "call" && (
                                item.logSource === "inbound_sim" ? (
                                  <PhoneIncoming className="w-3 h-3 text-[var(--accent)]" />
                                ) : (
                                  <Phone className="w-3 h-3 text-[var(--accent)]" />
                                )
                              )}
                              <span>{item.badge}</span>
                            </span>
                            {item.isInterested && item.badge !== "Interested" && (
                              <span className="text-[10px] font-semibold text-orange-700 bg-orange-50 px-2 py-0.5 rounded border border-orange-200 flex items-center gap-1">
                                🔥 Interested
                              </span>
                            )}
                            {item.logSource === "inbound_sim" && (
                              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 flex items-center gap-1">
                                <PhoneIncoming className="w-2.5 h-2.5 text-[var(--accent)]" />
                                Inbound Call (SIM)
                              </span>
                            )}
                            {item.scheduledTime && (
                              <span className="text-[11px] font-medium text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 flex items-center gap-1">
                                <Clock className="w-2.5 h-2.5 text-purple-500" />
                                Meeting: {formatDateTime(item.scheduledTime)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs text-[var(--text-muted)]">
                              {formatDateTime(item.timestamp)}
                            </span>
                            {canEditLogs && (item.sourceRefs.callLogIds.length > 0 || item.sourceRefs.stageHistoryIds.length > 0 || item.sourceRefs.deleteTaskIds.length > 0) && (
                              <button
                                type="button"
                                onClick={() =>
                                  editingItemId === item.id
                                    ? setEditingItemId(null)
                                    : startEditingItem({
                                        id: item.id,
                                        disposition: item.badge,
                                        remark: item.notes,
                                        scheduledTime: item.scheduledTime,
                                        callTime:
                                          item.sourceRefs.callLogIds.length > 0 ||
                                          item.sourceRefs.stageHistoryIds.length > 0
                                            ? item.timestamp
                                            : null,
                                      })
                                }
                                title="Edit log / scheduled time (Level 2 & 3)"
                                className="p-1 text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isLevel3Admin && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteLogId(
                                    confirmDeleteLogId === item.id ? null : item.id
                                  )
                                }
                                disabled={deletingLogId === item.id}
                                title="Delete log entry (Level 3 Super Admin only)"
                                className="p-1 text-[var(--text-muted)] hover:text-red-600 hover:bg-red-50 rounded-md transition-colors disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {canEditLogs && editingItemId === item.id && (
                          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2.5 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-emerald-900">
                                Edit Log Details (Level 2 &amp; 3)
                              </span>
                              <button
                                type="button"
                                onClick={() => setEditingItemId(null)}
                                className="text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {(item.sourceRefs.callLogIds.length > 0 || item.sourceRefs.stageHistoryIds.length > 0) && (
                              <div>
                                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                                  Outcome / Disposition
                                </label>
                                <select
                                  value={editLogDisposition}
                                  onChange={(e) => setEditLogDisposition(e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[var(--accent)]"
                                >
                                  {[
                                    "Interested",
                                    "Connected",
                                    "Callback",
                                    "Demo Scheduled",
                                    "Demo Done",
                                    "Future Requirement",
                                    "RNR",
                                    "Not Interested",
                                    "Invalid",
                                    "Already Using Our Service",
                                    "Already Purchased or Using Other Company Service",
                                  ].map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                  {editLogDisposition &&
                                    ![
                                      "Interested",
                                      "Connected",
                                      "Callback",
                                      "Demo Scheduled",
                                      "Demo Done",
                                      "Future Requirement",
                                      "RNR",
                                      "Not Interested",
                                      "Invalid",
                                      "Already Using Our Service",
                                      "Already Purchased or Using Other Company Service",
                                    ].includes(editLogDisposition) && (
                                      <option value={editLogDisposition}>{editLogDisposition}</option>
                                    )}
                                </select>
                              </div>
                            )}
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                                  Scheduled Meeting / Callback Time (12h AM/PM)
                                </label>
                                {editLogScheduledTime && (
                                  <button
                                    type="button"
                                    onClick={() => setEditLogScheduledTime("")}
                                    className="text-[10px] text-rose-600 hover:underline font-medium"
                                  >
                                    Clear time
                                  </button>
                                )}
                              </div>
                              <DateTime12hInput
                                value={editLogScheduledTime}
                                onChange={setEditLogScheduledTime}
                              />
                            </div>
                            {(item.sourceRefs.callLogIds.length > 0 || item.sourceRefs.stageHistoryIds.length > 0) && (
                              <div>
                                <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                                  Call / Activity Logged Time (12h AM/PM)
                                </label>
                                <DateTime12hInput
                                  value={editLogCallTime}
                                  onChange={setEditLogCallTime}
                                />
                              </div>
                            )}
                            <div>
                              <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                                Notes / Remark
                              </label>
                              <textarea
                                rows={2}
                                value={editLogRemark}
                                onChange={(e) => setEditLogRemark(e.target.value)}
                                className="w-full p-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
                              />
                            </div>
                            <div className="flex justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingItemId(null)}
                                disabled={savingEditLog}
                                className="px-3 py-1 rounded-lg bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] text-[var(--text-secondary)] font-medium"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSaveEditedLog({
                                    callLogIds: item.sourceRefs.callLogIds,
                                    stageHistoryIds: item.sourceRefs.stageHistoryIds,
                                    taskIds: Array.from(
                                      new Set([
                                        ...item.sourceRefs.deleteTaskIds,
                                        ...item.sourceRefs.revertTaskIds,
                                      ])
                                    ),
                                    includeDisposition:
                                      item.sourceRefs.callLogIds.length > 0 ||
                                      item.sourceRefs.stageHistoryIds.length > 0,
                                    includeCallTime:
                                      item.sourceRefs.callLogIds.length > 0 ||
                                      item.sourceRefs.stageHistoryIds.length > 0,
                                  })
                                }
                                disabled={savingEditLog}
                                className="px-3 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold disabled:opacity-50"
                              >
                                {savingEditLog ? "Saving..." : "Save Changes"}
                              </button>
                            </div>
                          </div>
                        )}

                        {isLevel3Admin && confirmDeleteLogId === item.id && (
                          <div className="flex items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs">
                            <span className="text-red-800 font-medium">
                              Delete this log from lead history &amp; reports?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLogId(null)}
                                disabled={deletingLogId === item.id}
                                className="px-2 py-1 rounded bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] font-medium"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteTimelineItem(item)}
                                disabled={deletingLogId === item.id}
                                className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50"
                              >
                                {deletingLogId === item.id ? "Deleting..." : "Confirm Delete"}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Meeting Link for Demo Scheduled */}
                        {item.meetingLink && (() => {
                          const safeLink = sanitizeExternalUrl(item.meetingLink);
                          return (
                            <div className="flex items-center gap-1.5 text-xs bg-purple-50/80 border border-purple-200 px-3 py-1.5 rounded-lg text-purple-800">
                              <Video className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                              <span className="font-semibold shrink-0">Meeting Link:</span>
                              {safeLink ? (
                                <a
                                  href={safeLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-purple-700 hover:text-purple-900 underline truncate inline-flex items-center gap-1"
                                >
                                  {safeLink}
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              ) : (
                                <span className="text-[var(--text-secondary)] truncate">{item.meetingLink}</span>
                              )}
                            </div>
                          );
                        })()}

                        {item.notes ? (
                          <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-surface-1)] p-2.5 rounded-lg border border-[var(--border-hairline)]">
                            {item.notes}
                          </p>
                        ) : (
                          item.type === "call" ? (
                            <p className="text-xs text-[var(--text-muted)] italic">No remark entered</p>
                          ) : null
                        )}

                        {item.recordingUrl && (
                          <div className="pt-1">
                            <AudioRecordingPlayer
                              recordingUrl={item.recordingUrl}
                              durationSeconds={item.durationSeconds || 0}
                            />
                          </div>
                        )}

                        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] pt-1">
                          <span>By: {item.repName || "System"}</span>
                          {item.durationSeconds && item.durationSeconds > 0 ? (
                            <span>Talk time: {item.durationSeconds}s</span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Initial Assignment Milestone (Level 2 & 3 only) */}
                  {canAssign && (
                    <div className="relative pl-6">
                      <div className="absolute -left-1.5 top-1 w-3 h-3 rounded-full bg-blue-600 border-2 border-white ring-2 ring-blue-100" />
                      <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200 flex items-center gap-1">
                            <UserCheck className="w-3 h-3 text-blue-600" />
                            Initial Lead Assignment
                          </span>
                          {lead.firstAssignedAt && (
                            <span className="text-xs text-blue-600 font-medium">
                              {formatDateTime(lead.firstAssignedAt)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Lead entered CRM from <strong>{lead.source}</strong> and was first assigned to{" "}
                          <strong className="text-blue-900">{lead.firstAssignedRep?.fullName || "Unassigned"}</strong>.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Follow-Ups & Tasks */}
          {activeTab === "tasks" && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-[var(--text-primary)] uppercase tracking-wide">
                Scheduled Follow-Ups & Demos
              </h3>
              {lead.tasks.length === 0 ? (
                <div className="text-center py-12 text-[var(--text-muted)] bg-[var(--bg-surface-2)] rounded-xl border border-dashed border-[var(--border-hairline)]">
                  <Calendar className="w-8 h-8 mx-auto mb-2 opacity-40 text-[var(--text-muted)]" />
                  <p className="text-sm font-medium">No scheduled tasks or demos</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {lead.tasks.map((task: any) => (
                    <div
                      key={task.id}
                      className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-xl p-4 shadow-xs space-y-2"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2">
                          {task.taskType === "product_demo" ? (
                            <Video className="w-4 h-4 text-purple-600" />
                          ) : (
                            <Clock className="w-4 h-4 text-blue-600" />
                          )}
                          <span className="text-xs font-bold text-[var(--text-primary)] capitalize">
                            {task.taskType.replace("_", " ")}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {canEditLogs && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  editingItemId === `tab-task-${task.id}`
                                    ? setEditingItemId(null)
                                    : startEditingItem({
                                        id: `tab-task-${task.id}`,
                                        remark: task.notes,
                                        scheduledTime: task.scheduledTime,
                                      })
                                }
                                title="Edit scheduled date/time or notes (Level 2 & 3)"
                                className="p-1 text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteTaskId === task.id ? (
                                <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-md px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    disabled={deletingTaskId === task.id}
                                    onClick={() => handleDeleteTask(task.id)}
                                    className="text-[10px] font-bold text-rose-700 hover:underline cursor-pointer"
                                  >
                                    {deletingTaskId === task.id ? "..." : "Delete"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteTaskId(null)}
                                    className="text-[10px] text-[var(--text-muted)] hover:underline cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTaskId(task.id)}
                                  title="Delete scheduled task (Level 2 & 3)"
                                  className="p-1 text-[var(--text-muted)] hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                          <span
                            className={cn(
                              "text-xs px-2 py-0.5 rounded-full font-semibold",
                              task.status === "completed"
                                ? "bg-green-100 text-green-700"
                                : "bg-amber-100 text-amber-700"
                            )}
                          >
                            {task.status}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                        {(task.repFullName || task.rep?.fullName) && (
                          <span className="inline-flex items-center gap-1 font-medium text-gray-700">
                            <User className="w-3 h-3 text-emerald-600" />
                            By: {task.repFullName || task.rep?.fullName}
                          </span>
                        )}
                        {task.createdAt && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-gray-400" />
                            Created: {formatDateTime(task.createdAt)}
                          </span>
                        )}
                        {task.updatedAt && task.updatedAt !== task.createdAt && (
                          <span>Updated: {formatDateTime(task.updatedAt)}</span>
                        )}
                      </div>
                      {task.scheduledTime ? (
                        <p className="text-xs text-[var(--text-secondary)]">
                          Scheduled for: <strong className="text-[var(--text-primary)]">{formatDateTime(task.scheduledTime)}</strong>
                        </p>
                      ) : (
                        <div className="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span className="font-medium">Date & time: TBD (Client yet to confirm — follow-up required)</span>
                        </div>
                      )}
                      {canEditLogs && editingItemId === `tab-task-${task.id}` && (
                        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-emerald-900">Edit Scheduled Follow-Up (12h AM/PM)</span>
                            {editLogScheduledTime && (
                              <button
                                type="button"
                                onClick={() => setEditLogScheduledTime("")}
                                className="text-[10px] text-rose-600 hover:underline font-medium"
                              >
                                Clear time
                              </button>
                            )}
                          </div>
                          <DateTime12hInput
                            value={editLogScheduledTime}
                            onChange={setEditLogScheduledTime}
                          />
                          <textarea
                            rows={2}
                            value={editLogRemark}
                            onChange={(e) => setEditLogRemark(e.target.value)}
                            placeholder="Notes / remark..."
                            className="w-full p-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingItemId(null)}
                              className="px-2.5 py-1 rounded bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] text-[var(--text-secondary)]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleSaveEditedLog({
                                  taskIds: [task.id],
                                  includeDisposition: false,
                                })
                              }
                              disabled={savingEditLog}
                              className="px-3 py-1 rounded bg-[var(--accent)] text-white font-semibold disabled:opacity-50"
                            >
                              {savingEditLog ? "Saving..." : "Save"}
                            </button>
                          </div>
                        </div>
                      )}
                      {task.notes && (
                        <p className="text-xs bg-[var(--bg-surface-2)] p-2 rounded-lg text-[var(--text-secondary)]">{task.notes}</p>
                      )}
                      {task.meetingLink && (() => {
                        const safeTaskLink = sanitizeExternalUrl(task.meetingLink);
                        return safeTaskLink ? (
                          <a
                            href={safeTaskLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-blue-600 hover:underline block"
                          >
                            Join Demo Meeting
                          </a>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)] block">{task.meetingLink}</span>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Commercial Deals */}
          {activeTab === "deals" && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-[var(--text-primary)] uppercase tracking-wide">
                Commercial Deals & Pipeline
              </h3>
              {lead.deals.length === 0 ? (
                <div className="text-center py-12 text-[var(--text-muted)] bg-[var(--bg-surface-2)] rounded-xl border border-dashed border-[var(--border-hairline)]">
                  <DollarSign className="w-8 h-8 mx-auto mb-2 opacity-40 text-[var(--text-muted)]" />
                  <p className="text-sm font-medium">No commercial deals linked to this lead</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {lead.deals.map((deal: any) => (
                    <div
                      key={deal.id}
                      className="bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-xl p-4 shadow-xs space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[var(--text-primary)]">{deal.serviceType}</span>
                        <div className="flex items-center gap-1.5">
                          {canEditLogs && (
                            confirmDeleteDealId === deal.id ? (
                              <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-md px-1.5 py-0.5">
                                <button
                                  type="button"
                                  disabled={deletingDealId === deal.id}
                                  onClick={() => handleDeleteDeal(deal.id)}
                                  className="text-[10px] font-bold text-rose-700 hover:underline cursor-pointer"
                                >
                                  {deletingDealId === deal.id ? "..." : "Delete"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDealId(null)}
                                  className="text-[10px] text-[var(--text-muted)] hover:underline cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDealId(deal.id)}
                                title="Delete deal (Level 2 & 3)"
                                className="p-1 text-[var(--text-muted)] hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                          <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold uppercase">
                            {deal.stage.replace("_", " ")}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
                        {(deal.repFullName || deal.rep?.fullName) && (
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)]">
                            <User className="w-3 h-3 text-emerald-600" />
                            By: {deal.repFullName || deal.rep?.fullName}
                          </span>
                        )}
                        {deal.createdAt && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[var(--text-muted)]" />
                            Created: {formatDateTime(deal.createdAt)}
                          </span>
                        )}
                        {deal.updatedAt && deal.updatedAt !== deal.createdAt && (
                          <span>Updated: {formatDateTime(deal.updatedAt)}</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <div>
                          <p className="text-xs text-[var(--text-muted)]">Quoted Value</p>
                          <p className="text-base font-bold text-green-700">
                            {formatCurrency(Number(deal.quotedPrice))}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-[var(--text-muted)]">Credits</p>
                          <p className="text-sm font-semibold text-[var(--text-secondary)]">
                            {deal.quantity.toLocaleString("en-IN")}
                          </p>
                        </div>
                      </div>
                      {deal.closingNotes && (
                        <p className="text-xs bg-[var(--bg-surface-2)] p-2 rounded-lg text-[var(--text-secondary)]">
                          {formatClosingNotes(deal.closingNotes)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Delete Confirmation Modal (Level 3 Super Admin Only) */}
      {showDeleteConfirm && lead && (
        <div className="fixed inset-0 bg-black/70 z-[60] flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-[var(--bg-surface-1)] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[var(--border-hairline)] space-y-4">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="text-center space-y-1">
              <h3 className="text-lg font-bold text-[var(--text-primary)]">Permanently Delete Lead?</h3>
              <p className="text-xs text-[var(--text-muted)]">
                You are about to permanently delete{" "}
                <strong className="text-[var(--text-primary)] font-semibold">
                  {lead.companyName || lead.contactName || lead.phoneNumber}
                </strong>
                . All associated call logs, scheduled tasks, payments, and pipeline deals will be erased.
              </p>
            </div>
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-[11px] font-medium">
              ⚠️ This action cannot be undone. Only Level 3 Super Admins possess lead deletion authority.
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] bg-[var(--bg-surface-2)] hover:bg-gray-200 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteLead}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition shadow-xs disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
              >
                {isDeleting ? "Deleting..." : "Yes, Delete Lead"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
