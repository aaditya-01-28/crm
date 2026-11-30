"use client";

import { useState, useEffect, useRef } from "react";
import {
  Phone,
  MessageCircle,
  Building2,
  User,
  Tag,
  Hash,
  Edit3,
  Check,
  X,
  Languages,
  Smartphone,
  PhoneCall,
  PhoneOff,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  FileText,
} from "lucide-react";
import {
  buildWALink,
  WA_PITCH,
  cn,
  formatDuration,
  formatLanguageLabels,
  LEAD_LANGUAGES,
  parseServices,
} from "@/lib/utils";
import { MultiServiceSelect } from "@/components/common/MultiServiceSelect";
import { MultiLanguageSelect } from "@/components/common/MultiLanguageSelect";
import { DispositionBar } from "./DispositionBar";
import { WhatsAppTemplateModal } from "./WhatsAppTemplateModal";
import { toast } from "sonner";

interface Lead {
  id: string;
  phoneNumber: string;
  contactName: string | null;
  companyName: string | null;
  businessVertical: string | null;
  serviceType: string | null;
  preferredLanguage?: string | null;
  source: string;
  status: string;
  rnrCount: number;
}

interface DialerCardProps {
  lead: Lead;
  onDisposed: (nextLead: Lead | null) => void;
  onCallLogged?: () => void;
}

export function DialerCard({ lead: initialLead, onDisposed, onCallLogged }: DialerCardProps) {
  const [lead, setLead] = useState<Lead>(initialLead);
  const [callStarted, setCallStarted] = useState(false);
  const [callStartTime, setCallStartTime] = useState<Date | null>(null);
  const [callDurationSeconds, setCallDurationSeconds] = useState(0);
  const [isDisposing, setIsDisposing] = useState(false);

  // Push-to-dial status
  const [pushStatus, setPushStatus] = useState<
    "idle" | "dispatching" | "ringing" | "in_call" | "failed"
  >("idle");
  const [pushJobId, setPushJobId] = useState<string | null>(null);

  // In-call UI controls
  const [isMuted, setIsMuted] = useState(false);
  const [isOnHold, setIsOnHold] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);

  // Quick note
  const [quickNote, setQuickNote] = useState("");

  // WhatsApp template modal
  const [showWAModal, setShowWAModal] = useState(false);

  // Edit Lead state
  const [isEditingLead, setIsEditingLead] = useState(false);
  const [editContactName, setEditContactName] = useState(lead.contactName || "");
  const [editCompanyName, setEditCompanyName] = useState(lead.companyName || "");
  const [editVertical, setEditVertical] = useState(lead.businessVertical || "");
  const [editServices, setEditServices] = useState<string[]>(
    lead.serviceType ? parseServices(lead.serviceType) : []
  );
  const [editLanguages, setEditLanguages] = useState<string[]>(
    lead.preferredLanguage ? lead.preferredLanguage.split(",").map((s) => s.trim()).filter(Boolean) : []
  );
  const [isSavingLead, setIsSavingLead] = useState(false);

  // Reset when queue moves to next lead
  if (lead.id !== initialLead.id) {
    setLead(initialLead);
    setEditContactName(initialLead.contactName || "");
    setEditCompanyName(initialLead.companyName || "");
    setEditVertical(initialLead.businessVertical || "");
    setEditServices(initialLead.serviceType ? parseServices(initialLead.serviceType) : []);
    setEditLanguages(initialLead.preferredLanguage ? initialLead.preferredLanguage.split(",").map((s) => s.trim()).filter(Boolean) : []);
    setIsEditingLead(false);
    setCallStarted(false);
    setCallStartTime(null);
    setCallDurationSeconds(0);
    setPushStatus("idle");
    setPushJobId(null);
    setQuickNote("");
  }

  // Active call duration timer
  useEffect(() => {
    let interval: any = null;
    if (callStarted && callStartTime) {
      interval = setInterval(() => {
        setCallDurationSeconds(Math.round((Date.now() - callStartTime.getTime()) / 1000));
      }, 1000);
    } else {
      setCallDurationSeconds(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [callStarted, callStartTime]);

  // Push-to-dial status poller — tracks ringing -> in_call -> completed (auto-ends when disposed from APK)
  useEffect(() => {
    if (!pushJobId || pushStatus === "idle") return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/telephony/push-to-dial?jobId=${pushJobId}`);
        if (!res.ok) return;
        const data = await res.json();
        const job = data.job;
        if (!job) return;

        if (job.status === "ringing" && pushStatus !== "ringing") {
          setPushStatus("ringing");
        } else if (job.status === "in_call") {
          if (pushStatus !== "in_call") {
            setPushStatus("in_call");
            if (!callStarted) {
              setCallStarted(true);
              setCallStartTime(new Date());
            }
            toast.success("📱 Phone Companion Connected! Call is now live on SIM.");
          }
        } else if (job.status === "completed") {
          clearInterval(interval);
          setCallStarted(false);
          setCallStartTime(null);
          setPushStatus("idle");
          setPushJobId(null);
          toast.success("📱 Call ended & logged from Textora Dialer! Loading next lead...");
          onDisposed(null);
        } else if (job.status === "cancelled") {
          clearInterval(interval);
          setCallStarted(false);
          setCallStartTime(null);
          setPushStatus("idle");
          setPushJobId(null);
        }
      } catch (_) {}
    }, 1500);

    return () => clearInterval(interval);
  }, [pushJobId, pushStatus, callStarted, callStartTime, onDisposed]);

  // Option B: Trigger call via Android phone companion
  // Fix: Do NOT start timer here — wait until telephony confirms call is live
  async function handlePushToDial() {
    setPushStatus("dispatching");
    // Do NOT set callStarted=true here; timer only starts when status becomes "in_call"

    try {
      const res = await fetch("/api/telephony/push-to-dial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          phoneNumber: lead.phoneNumber,
          contactName: lead.contactName,
          companyName: lead.companyName,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to dispatch push-to-dial signal");
        setPushStatus("idle");
        return;
      }

      setPushJobId(data.job.id);
      setPushStatus("ringing");
      toast.success("⚡ Signal dispatched! Check your phone companion.");
    } catch (_) {
      toast.error("Network error dispatching push-to-dial");
      setPushStatus("idle");
    }
  }

  // End active call and focus on disposition
  function handleEndActiveCall() {
    setCallStarted(false);
    setPushStatus("idle");
    if (pushJobId) {
      fetch("/api/telephony/push-to-dial", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: pushJobId, status: "completed" }),
      }).catch(() => {});
    }
    toast.info("Call ended. Select disposition below to save outcome.");
  }

  // Save edited lead details
  async function handleSaveLeadDetails(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingLead(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactName: editContactName.trim() || null,
          companyName: editCompanyName.trim() || null,
          businessVertical: editVertical.trim() || null,
          serviceType: editServices.join(", ") || null,
          preferredLanguage: editLanguages.join(", ") || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update lead details");
        return;
      }
      setLead((prev) => ({
        ...prev,
        contactName: editContactName.trim() || null,
        companyName: editCompanyName.trim() || null,
        businessVertical: editVertical.trim() || null,
        serviceType: editServices.join(", ") || null,
        preferredLanguage: editLanguages.join(", ") || null,
      }));
      setIsEditingLead(false);
      toast.success("Lead details updated ✅");
    } catch {
      toast.error("Network error saving lead");
    } finally {
      setIsSavingLead(false);
    }
  }

  // Log disposition and auto-advance
  async function handleDispose(
    disposition: string,
    extra?: {
      remark?: string;
      callbackDatetime?: string;
      demoDatetime?: string;
      decisionMakerName?: string;
      meetingLink?: string;
    }
  ) {
    setIsDisposing(true);
    const durationSeconds = callDurationSeconds > 0
      ? callDurationSeconds
      : callStartTime
      ? Math.round((Date.now() - callStartTime.getTime()) / 1000)
      : 0;

    const mergedRemark = [quickNote.trim(), extra?.remark?.trim()]
      .filter(Boolean)
      .join(" • ") || undefined;

    try {
      const res = await fetch(`/api/leads/${lead.id}/dispose`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disposition,
          durationSeconds,
          ...extra,
          remark: mergedRemark,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to log disposition");
        return;
      }
      toast.success(`✅ ${disposition} logged`);
      setCallStarted(false);
      setCallStartTime(null);
      setCallDurationSeconds(0);
      setPushStatus("idle");
      setPushJobId(null);
      setQuickNote("");
      setIsEditingLead(false);
      onCallLogged?.();
      onDisposed(data.nextLead);
    } catch {
      toast.error("Network error");
    } finally {
      setIsDisposing(false);
    }
  }

  return (
    <div className="bg-[var(--bg-surface-1)] rounded-xl border border-[var(--border-hairline)] overflow-hidden">
      {/* Card Header */}
      <div className="bg-[var(--bg-surface-2)] px-6 py-5 border-b border-[var(--border-hairline)] border-t-2 border-t-[var(--accent)]">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span
                className={cn(
                  "text-xs font-medium px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] border border-emerald-500/20 capitalize"
                )}
              >
                {lead.status.replace(/_/g, " ")}
              </span>
              {lead.businessVertical && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-[var(--bg-surface-1)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
                  {lead.businessVertical}
                </span>
              )}
              {lead.serviceType && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-[var(--bg-surface-1)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
                  {lead.serviceType}
                </span>
              )}
              {lead.preferredLanguage && (
                <span className="text-xs bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-500/20 px-2 py-0.5 rounded-md font-medium flex items-center gap-1">
                  <Languages className="w-3 h-3" />
                  {formatLanguageLabels(lead.preferredLanguage) || lead.preferredLanguage}
                </span>
              )}
              {lead.rnrCount > 0 && (
                <span className="text-xs bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/25 px-2 py-0.5 rounded-md font-mono font-semibold tabular-nums">
                  RNR ×{lead.rnrCount}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <h2 className="text-xl font-semibold text-[var(--text-primary)] tracking-tight">
                {lead.companyName || "Unnamed prospect"}
              </h2>
              <button
                type="button"
                onClick={() => setIsEditingLead(!isEditingLead)}
                title="Edit lead contact or company name"
                className="text-[var(--text-muted)] hover:text-[var(--accent)] p-1 rounded-lg hover:bg-[var(--bg-surface-hover)] transition cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {lead.contactName ? (
                <p className="text-[var(--text-secondary)] text-sm flex items-center gap-1.5 font-medium">
                  <User className="w-3.5 h-3.5 text-[var(--accent)]" />
                  {lead.contactName}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingLead(true)}
                  className="text-xs text-[var(--accent)] hover:underline font-medium flex items-center gap-1 cursor-pointer"
                >
                  <User className="w-3 h-3" />
                  Add contact name
                </button>
              )}
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className="text-[var(--text-muted)] text-xs">Source</p>
            <p className="text-[var(--text-primary)] text-sm font-medium">{lead.source}</p>
          </div>
        </div>
      </div>

      {/* Inline Quick Edit Form */}
      {isEditingLead && (
        <form
          onSubmit={handleSaveLeadDetails}
          className="bg-emerald-50/70 border-b border-emerald-200 p-4 space-y-3 animate-in fade-in duration-150"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
              Edit Lead Details (Representative Entry)
            </p>
            <button
              type="button"
              onClick={() => setIsEditingLead(false)}
              className="text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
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
                className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)]"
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
                className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)]"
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
                className="w-full text-xs px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-[var(--accent)]"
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

            <div className="sm:col-span-2">
              <MultiServiceSelect
                selectedServices={editServices}
                onChange={setEditServices}
                label="Interested Services (Multiple selection)"
                placeholder="+ Add service interest..."
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsEditingLead(false)}
              className="px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-2)] rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingLead}
              className="px-4 py-1.5 text-xs bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold rounded-lg flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {isSavingLead ? "Saving..." : "Save Details"}
            </button>
          </div>
        </form>
      )}

      {/* Card Body */}
      <div className="px-6 py-5 space-y-5">
        {/* Info Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[var(--bg-surface-2)] p-3.5 rounded-xl border border-[var(--border-hairline)]">
          <InfoItem icon={Phone} label="Phone Number" value={lead.phoneNumber} />
          <InfoItem icon={Building2} label="Vertical" value={lead.businessVertical || "General"} />
          <InfoItem icon={Tag} label="Service" value={lead.serviceType || "WhatsApp API"} />
          <InfoItem icon={Hash} label="Outbound Attempts" value={`${lead.rnrCount} RNR`} />
        </div>

        {/* ACTIVE CALL HUD (When call is active or ringing) */}
        {callStarted && (
          <div className="p-4 rounded-xl bg-slate-900 text-white border border-slate-800 border-l-2 border-l-[var(--accent)] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {/* Live indicator */}
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-emerald-400">
                      {pushStatus === "dispatching"
                        ? "Signal Dispatched"
                        : pushStatus === "ringing"
                        ? "Phone Companion Ringing"
                        : "Live SIM Telephony"}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[11px] font-mono font-medium bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400" /> Rec
                    </span>
                  </div>
                  <p className="text-sm font-mono mt-0.5 tabular-nums">
                    Connected to <strong className="text-white font-medium">{lead.phoneNumber}</strong>
                  </p>
                </div>
              </div>

              {/* Call Duration */}
              <div className="text-right">
                <span className="text-xs text-[var(--text-muted)] font-mono block">
                  Duration
                </span>
                <span className="font-mono text-2xl font-black text-emerald-400">
                  {formatDuration(callDurationSeconds)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Primary Call & WhatsApp Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Push-to-Dial Phone Companion (Android SIM dialer) */}
          <button
            type="button"
            onClick={handlePushToDial}
            disabled={callStarted}
            className="flex items-center justify-center gap-2 bg-[#00c853] hover:bg-[#00b248] text-white font-bold py-3.5 px-4 rounded-xl transition text-xs shadow-sm cursor-pointer disabled:opacity-50"
            title="Pushes dial command to your paired Android smartphone"
          >
            <Smartphone className="w-4 h-4" />
            <span>
              {pushStatus === "dispatching"
                ? "Signaling Phone..."
                : pushStatus === "ringing"
                ? "Phone Dialing..."
                : "Push-to-Dial Phone"}
            </span>
          </button>

          {/* Quick WhatsApp Template Modal */}
          <button
            type="button"
            onClick={() => setShowWAModal(true)}
            className="flex items-center justify-center gap-2 bg-[#00b87c] hover:bg-[#00a36c] text-white font-bold py-3.5 px-4 rounded-xl transition text-xs shadow-sm cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Quick WhatsApp</span>
          </button>
        </div>

        {/* Quick Call Note / Observation Input */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Call Observation / Quick Note
            </label>
            <span className="text-[11px] text-[var(--text-muted)]">Auto-attached to disposition</span>
          </div>
          <div className="relative">
            <FileText className="w-4 h-4 absolute left-3.5 top-3 text-[var(--text-muted)]" />
            <input
              type="text"
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              placeholder="e.g. 'Interested in 50k WhatsApp API credits, requested demo tomorrow 4 PM'..."
              className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-xl text-xs text-[var(--text-primary)] placeholder-gray-400 focus:bg-[var(--bg-surface-1)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:border-[var(--accent)] transition"
            />
          </div>
        </div>

        {/* Grouped Disposition Bar */}
        <div className="pt-2 border-t border-[var(--border-hairline)]">
          <DispositionBar
            onDispose={handleDispose}
            disabled={isDisposing}
            leadId={lead.id}
            quickNote={quickNote}
          />
        </div>
      </div>

      {/* WhatsApp Pre-Approved Templates Modal */}
      {showWAModal && (
        <WhatsAppTemplateModal
          lead={lead}
          onClose={() => setShowWAModal(false)}
        />
      )}
    </div>
  );
}

function InfoItem({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <div className="w-7 h-7 rounded-lg bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
        <Icon className="w-3.5 h-3.5 text-[var(--text-muted)]" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] text-[var(--text-muted)] leading-tight uppercase font-medium">{label}</p>
        <p className="text-xs font-semibold text-[var(--text-primary)] leading-tight truncate mt-0.5">
          {value}
        </p>
      </div>
    </div>
  );
}
