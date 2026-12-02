"use client";

import { useState, useEffect, useRef } from "react";
import { DateTime12hInput } from "@/components/common/DateTime12hInput";
import {
  X,
  ArrowLeft,
  Search,
  Check,
  Building2,
  User,
  Phone,
  MapPin,
  Tag,
  Plus,
  UserPlus,
  CheckCircle2,
  Trash2,
  Video,
  FileText,
  DollarSign,
  Trophy,
  AlertOctagon,
  Calendar,
  CreditCard,
  Mail,
  Clock,
  Layers,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { MultiServiceSelect } from "@/components/common/MultiServiceSelect";
import { parseServices, formatCurrency, calculateGST } from "@/lib/utils";
import { useTenantCatalog } from "@/lib/use-tenant-catalog";

interface Deal {
  id: string;
  serviceType: string;
  quantity: number;
  quotedPrice: string;
  expectedClosingDate: string | null;
  closingNotes: string | null;
  leadId: string;
  repId?: string | null;
  stage: string;
  createdAt?: string;
  updatedAt?: string;
  rep?: {
    fullName: string;
    email?: string;
  } | null;
  splits?: Array<{
    repId: string;
    repName?: string;
    percentage: number;
    isPrimary: boolean;
    status: string;
  }>;
  lead: {
    companyName: string | null;
    contactName: string | null;
    phoneNumber: string;
    businessVertical?: string | null;
    customMetadata?: {
      address?: string;
      customerEmail?: string;
      email?: string;
      [key: string]: any;
    } | null;
  };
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
}

interface LeadOption {
  id: string;
  companyName: string | null;
  contactName: string | null;
  phoneNumber: string;
  businessVertical: string | null;
  serviceType: string | null;
  customMetadata?: {
    address?: string;
    [key: string]: any;
  } | null;
}

export interface CommercialItem {
  id?: string;
  serviceType: string;
  quantity: string;
  quotedPrice: string;
  stage: string;
  closingDate: string;
  notes: string;

  // Demo Scheduled specific
  demoDate?: string;
  meetingLink?: string;
  decisionMakerName?: string;
  demoNotes?: string;

  // Demo Done & Quote Sent specific
  quoteSentDate?: string;
  contactBackDate?: string;
  followupChannel?: string;
  demoFeedback?: string;

  // Payment Pending specific
  paymentMode?: string;
  paymentDueDate?: string;

  // Closed Won specific
  executiveName?: string;
  executiveEmail?: string;
  wonDate?: string;
  userType?: string;
  productName?: string;
  productDescription?: string;
  creditsToAdd?: string;
  userId?: string;
  customerCompanyName?: string;
  customerName?: string;
  customerContactNumber?: string;
  customerEmail?: string;
  originalAmount?: string;
  taxAmount?: string;
  tds?: string;
  finalAmount?: string;
  gstinNumber?: string;
  utrReference?: string;
  paymentScreenshotUrl?: string;

  // Closed Lost specific
  lostReason?: string;
  competitorName?: string;
  lostRemarks?: string;
  recontactDate?: string;
}

const STAGES = [
  { value: "demo_scheduled", label: "Demo Scheduled", icon: Video, color: "text-purple-600 bg-purple-50 border-purple-200" },
  { value: "demo_done", label: "Demo Done", icon: CheckCircle2, color: "text-teal-600 bg-teal-50 border-teal-200" },
  { value: "quote_sent", label: "Quote Sent", icon: FileText, color: "text-amber-600 bg-amber-50 border-amber-200" },
  { value: "payment_pending", label: "Payment Pending", icon: DollarSign, color: "text-orange-600 bg-orange-50 border-orange-200" },
  { value: "closed_won", label: "Closed Won 🏆", icon: Trophy, color: "text-emerald-700 bg-emerald-50 border-emerald-300" },
  { value: "closed_lost", label: "Closed Lost", icon: AlertOctagon, color: "text-rose-600 bg-rose-50 border-rose-200" },
];

function formatForDateTimeLocal(dateStr?: string | Date | null): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getDefaultNextDayFollowup(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(11, 0, 0, 0);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T11:00`;
}

function getDefaultTomorrowDemo(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(11, 0, 0, 0);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T11:00`;
}

export function DealModal({
  deal,
  onClose,
  onSaved,
  canEdit = true,
  canDelete = false,
}: {
  deal: Deal | null;
  onClose: () => void;
  onSaved: () => void;
  canEdit?: boolean;
  canDelete?: boolean;
}) {
  const isEdit = !!deal;
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Current session user & selectable team members for 2-rep split deals
  const [currentUser, setCurrentUser] = useState<{ id?: string; fullName?: string; email?: string } | null>(null);
  const [teamMembers, setTeamMembers] = useState<Array<{ id: string; fullName: string; role: string }>>([]);

  // 2-Rep Percentage Split state (e.g., 60% Primary Rep / 40% Partner Rep)
  const [isSplitDeal, setIsSplitDeal] = useState<boolean>(() =>
    Boolean(deal?.splits && deal.splits.length >= 2)
  );
  const [primaryRepId, setPrimaryRepId] = useState<string>(() => {
    const primary = deal?.splits?.find((s) => s.isPrimary);
    return primary?.repId || deal?.repId || "";
  });
  const [primarySplitPct, setPrimarySplitPct] = useState<string>(() => {
    const primary = deal?.splits?.find((s) => s.isPrimary);
    return primary ? String(primary.percentage) : "50";
  });
  const [partnerRepId, setPartnerRepId] = useState<string>(() => {
    const partner = deal?.splits?.find((s) => !s.isPrimary);
    return partner?.repId || "";
  });
  const [partnerSplitPct, setPartnerSplitPct] = useState<string>(() => {
    const partner = deal?.splits?.find((s) => !s.isPrimary);
    return partner ? String(partner.percentage) : "50";
  });

  // Existing Recharge Customer auto-detection state (for + New Deal)
  const [customerHistory, setCustomerHistory] = useState<{
    isExistingCustomer: boolean;
    latestCustomerEmail: string | null;
    latestGstin: string | null;
    latestPaymentMode: string | null;
    accountsByService: Array<{
      serviceType: string;
      productName: string;
      panelUserId: string;
      userType: string;
      customerEmail: string | null;
      gstin: string | null;
    }>;
  } | null>(null);
  const [touchedFields, setTouchedFields] = useState<Set<string>>(() => new Set());
  const [uploadingReceiptIdx, setUploadingReceiptIdx] = useState<number | null>(null);

  const handleReceiptUpload = async (idx: number, file: File) => {
    setUploadingReceiptIdx(idx);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload/receipt", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.publicUrl) {
        throw new Error(data.error || "Failed to upload payment screenshot");
      }
      updateCommercial(idx, "paymentScreenshotUrl", data.publicUrl);
      toast.success("Payment screenshot uploaded ✅");
    } catch (err: any) {
      toast.error(err?.message || "Failed to upload payment screenshot");
    } finally {
      setUploadingReceiptIdx(null);
    }
  };

  const markFieldTouched = (field: string) => {
    setTouchedFields((prev) => {
      if (prev.has(field)) return prev;
      const next = new Set(prev);
      next.add(field);
      return next;
    });
  };

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          setCurrentUser(data.user);
          if (!deal) {
            setPrimaryRepId((prev) => prev || data.user.id || "");
            setCommercials((prev) =>
              prev.map((c, idx) =>
                idx === 0
                  ? {
                      ...c,
                      executiveName: c.executiveName || data.user.fullName || "Sales Executive",
                      executiveEmail: c.executiveEmail || data.user.email || "",
                    }
                  : c
              )
            );
          }
        }
      })
      .catch(() => {});

    fetch("/api/team?mode=select")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.users)) {
          setTeamMembers(data.users);
        }
      })
      .catch(() => {});
  }, [deal]);

  // Close modal on Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Lead Link & Customer Details State
  const [leadId, setLeadId] = useState(deal?.leadId || "");
  const [phoneNumber, setPhoneNumber] = useState(deal?.lead?.phoneNumber || "");
  const [contactName, setContactName] = useState(deal?.lead?.contactName || "");
  const [companyName, setCompanyName] = useState(deal?.lead?.companyName || "");
  const [address, setAddress] = useState(
    deal?.lead?.customMetadata?.address || deal?.lead?.businessVertical || ""
  );

  const { serviceNames: catalogServices, grouped: catalogGroups } = useTenantCatalog();

  // Multi-service State (Top-level customer interested services)
  const [selectedServices, setSelectedServices] = useState<string[]>(
    deal?.serviceType ? parseServices(deal.serviceType) : []
  );

  // Dynamic Array of Deal Commercials & Pipeline Stages
  const [commercials, setCommercials] = useState<CommercialItem[]>(() => {
    let parsedDossier: Record<string, any> | null = null;
    if (deal?.closingNotes) {
      try {
        const obj = JSON.parse(deal.closingNotes);
        if (typeof obj === "object" && obj !== null) {
          parsedDossier = obj;
        }
      } catch {}
    }

    const pickPositiveStr = (...vals: Array<string | number | null | undefined>): string | null => {
      for (const v of vals) {
        if (v === null || v === undefined || v === "") continue;
        const num = typeof v === "number" ? v : parseFloat(String(v));
        if (!isNaN(num) && num > 0) return String(v);
      }
      return null;
    };

    const pay = deal?.payment;
    const repName =
      parsedDossier?.executiveName ||
      deal?.rep?.fullName ||
      "";
    const repEmail =
      parsedDossier?.executiveEmail ||
      deal?.rep?.email ||
      "";

    const userType = pay?.userType || parsedDossier?.userType || "new_user";
    const paymentMode = pay?.paymentMode || parsedDossier?.paymentMode || "UPI / QR";
    const creditsToAdd =
      pickPositiveStr(
        deal?.quantity,
        pay?.creditsToAdd,
        parsedDossier?.creditsToAdd,
        parsedDossier?.quantity
      ) || "0";
    const rawOriginal =
      pickPositiveStr(
        pay?.originalAmount,
        parsedDossier?.originalAmount,
        deal?.quotedPrice,
        pay?.finalAmount,
        parsedDossier?.finalAmount
      ) || "0";
    const originalNum = parseFloat(rawOriginal);
    const originalAmount =
      !isNaN(originalNum) && originalNum > 0
        ? (Number.isInteger(originalNum) ? String(originalNum) : originalNum.toFixed(2))
        : "0";
    const taxAmount = pay?.taxAmount && parseFloat(pay.taxAmount) > 0
      ? parseFloat(pay.taxAmount).toFixed(2)
      : (parsedDossier?.taxAmount && parseFloat(parsedDossier.taxAmount) > 0
          ? parseFloat(parsedDossier.taxAmount).toFixed(2)
          : (parseFloat(originalAmount || "0") * 0.18).toFixed(2));
    const tds = pay?.tdsAmount && parseFloat(pay.tdsAmount) > 0
      ? parseFloat(pay.tdsAmount).toFixed(2)
      : parsedDossier?.tds || "0";
    const finalAmount = pay?.finalAmount && parseFloat(pay.finalAmount) > 0
      ? parseFloat(pay.finalAmount).toFixed(2)
      : (parsedDossier?.finalAmount && parseFloat(parsedDossier.finalAmount) > 0
          ? parseFloat(parsedDossier.finalAmount).toFixed(2)
          : (parseFloat(originalAmount || "0") * 1.18).toFixed(2));

    const istToday = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split("T")[0];
    const quoteSentDate =
      parsedDossier?.quoteSentDate ||
      (deal?.createdAt
        ? new Date(new Date(deal.createdAt).getTime() + 5.5 * 60 * 60 * 1000).toISOString().split("T")[0]
        : null) ||
      istToday;

    const wonDate =
      parsedDossier?.wonDate ||
      (pay?.createdAt ? pay.createdAt.split("T")[0] : null) ||
      (deal?.createdAt ? deal.createdAt.split("T")[0] : null) ||
      istToday;

    return [
      {
        id: deal?.id,
        serviceType:
          deal?.serviceType
            ? parseServices(deal.serviceType)[0] || deal.serviceType
            : "WhatsApp API",
        quantity: creditsToAdd,
        quotedPrice: originalAmount,
        stage: deal?.stage || "quote_sent",
        closingDate: deal?.expectedClosingDate
          ? deal.expectedClosingDate.split("T")[0]
          : "",
        notes: parsedDossier ? (parsedDossier.notes || "") : (deal?.closingNotes || ""),
        quoteSentDate,
        contactBackDate: parsedDossier?.contactBackDate ? formatForDateTimeLocal(parsedDossier.contactBackDate) : getDefaultNextDayFollowup(),
        demoDate:
          deal?.demoTask?.scheduledTime
            ? formatForDateTimeLocal(deal.demoTask.scheduledTime)
            : parsedDossier?.demoDate
            ? formatForDateTimeLocal(parsedDossier.demoDate)
            : getDefaultTomorrowDemo(),
        meetingLink:
          deal?.demoTask?.meetingLink ||
          parsedDossier?.meetingLink ||
          "",
        decisionMakerName: parsedDossier?.decisionMakerName || "",
        demoNotes:
          deal?.demoTask?.notes ||
          parsedDossier?.demoNotes ||
          "",
        followupChannel: parsedDossier?.followupChannel || "phone",
        demoFeedback: parsedDossier?.demoFeedback || "",
        paymentDueDate: parsedDossier?.paymentDueDate || "",
        lostReason: parsedDossier?.lostReason || "",
        competitorName: parsedDossier?.competitorName || "",
        recontactDate: parsedDossier?.recontactDate || "",
        lostRemarks: parsedDossier?.lostRemarks || "",

        // Closed Won / Onboarding Dossier fields
        executiveName: repName,
        executiveEmail: repEmail,
        wonDate,
        userType,
        paymentMode,
        productName: parsedDossier?.productName || deal?.serviceType || "WhatsApp API",
        productDescription: parsedDossier?.productDescription || "",
        creditsToAdd,
        userId:
          pay?.panelUserId ||
          parsedDossier?.userId ||
          (deal?.leadId ? `TXT_${deal.leadId.slice(0, 6).toUpperCase()}` : ""),
        customerCompanyName:
          parsedDossier?.customerCompanyName || deal?.lead?.companyName || "",
        customerName:
          parsedDossier?.customerName || deal?.lead?.contactName || "",
        customerContactNumber:
          parsedDossier?.customerContactNumber || deal?.lead?.phoneNumber || "",
        customerEmail:
          parsedDossier?.customerEmail ||
          deal?.lead?.customMetadata?.customerEmail ||
          deal?.lead?.customMetadata?.email ||
          "",
        originalAmount,
        taxAmount,
        tds,
        finalAmount,
        gstinNumber: pay?.gstin || parsedDossier?.gstinNumber || "",
        utrReference: parsedDossier?.utrReference || "",
        paymentScreenshotUrl:
          pay?.screenshotUrl || parsedDossier?.paymentScreenshotUrl || "",
      },
    ];
  });

  const [saving, setSaving] = useState(false);

  // Live Autocomplete Search State
  const [leadSearch, setLeadSearch] = useState(
    deal?.lead
      ? `${deal.lead.companyName || deal.lead.contactName || ""} (${deal.lead.phoneNumber})`
      : ""
  );
  const [leadOptions, setLeadOptions] = useState<LeadOption[]>([]);
  const [showLeadDrop, setShowLeadDrop] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Auto-detect existing customer recharge history when lead or phone changes in + New Deal mode
  useEffect(() => {
    if (isEdit) return;
    const cleanDigits = phoneNumber.replace(/\D/g, "");
    if (!leadId && cleanDigits.length < 10) {
      setCustomerHistory(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (leadId) params.set("leadId", leadId);
        if (cleanDigits.length >= 7) params.set("phone", cleanDigits);
        const res = await fetch(`/api/deals/customer-history?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const hist = await res.json();
        if (cancelled) return;
        setCustomerHistory(hist);
        if (hist?.isExistingCustomer) {
          setCommercials((prev) =>
            prev.map((item) => applyCustomerHistoryToItem(item, hist, touchedFields, leadId))
          );
        }
      } catch {}
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isEdit, leadId, phoneNumber]);

  function handleSearchChange(val: string) {
    setLeadSearch(val);
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (!val || val.trim().length < 2) {
      setLeadOptions([]);
      setShowLeadDrop(false);
      return;
    }

    searchTimeoutRef.current = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/leads?search=${encodeURIComponent(val.trim())}&limit=10`
        );
        if (res.ok) {
          const data = await res.json();
          setLeadOptions(data.leads || []);
          setShowLeadDrop(true);
        }
      } catch (err) {
        console.error("Error searching leads:", err);
      } finally {
        setIsSearching(false);
      }
    }, 250);
  }

  function handleSelectLead(lead: LeadOption) {
    setLeadId(lead.id);
    setPhoneNumber(lead.phoneNumber || "");
    setContactName(lead.contactName || "");
    setCompanyName(lead.companyName || "");
    setAddress(lead.customMetadata?.address || lead.businessVertical || "");

    if (lead.serviceType) {
      const services = parseServices(lead.serviceType);
      if (services.length > 0) {
        setSelectedServices(services);
        setCommercials((prev) => {
          if (
            prev.length === 1 &&
            (!prev[0].quantity || prev[0].serviceType === "WhatsApp API")
          ) {
            return [{ ...prev[0], serviceType: services[0] }];
          }
          return prev;
        });
      }
    }

    setLeadSearch(
      `${lead.companyName || lead.contactName || "Lead"} (${lead.phoneNumber})`
    );
    setShowLeadDrop(false);
    toast.success("Lead details auto-filled ✅");
  }

  function applyCustomerHistoryToItem(
    item: CommercialItem,
    history: typeof customerHistory,
    touched: Set<string>,
    activeLeadId: string
  ): CommercialItem {
    if (!history?.isExistingCustomer || item.stage !== "closed_won") {
      return item;
    }

    const next = { ...item };
    const norm = (s?: string | null) => (s || "").trim().toLowerCase();
    const targetSvc = norm(item.serviceType);

    if (!touched.has("userType")) {
      next.userType = "existing_user";
    }

    const matchingAccount = history.accountsByService.find(
      (acc) =>
        norm(acc.serviceType) === targetSvc ||
        norm(acc.productName) === targetSvc
    );

    if (!touched.has("userId")) {
      if (matchingAccount?.panelUserId) {
        next.userId = matchingAccount.panelUserId;
      } else {
        next.userId = activeLeadId ? `TXT_${activeLeadId.slice(0, 6).toUpperCase()}` : "";
      }
    }

    if (!touched.has("customerEmail")) {
      const matchedEmail = matchingAccount?.customerEmail || history.latestCustomerEmail;
      if (matchedEmail) {
        next.customerEmail = matchedEmail;
      }
    }

    if (!touched.has("gstinNumber")) {
      const matchedGstin = matchingAccount?.gstin || history.latestGstin;
      if (matchedGstin) {
        next.gstinNumber = matchedGstin;
      }
    }

    return next;
  }

  function handleClearLead() {
    setLeadId("");
    setLeadSearch("");
    setPhoneNumber("");
    setContactName("");
    setCompanyName("");
    setAddress("");
    setCustomerHistory(null);
    setTouchedFields(new Set());
    const defaultSvc = catalogServices[0] || "";
    setSelectedServices(defaultSvc ? [defaultSvc] : []);
    setCommercials([
      {
        serviceType: defaultSvc,
        quantity: "0",
        quotedPrice: "0",
        stage: "quote_sent",
        closingDate: "",
        quoteSentDate: new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split("T")[0],
        notes: "",
        contactBackDate: getDefaultNextDayFollowup(),
        demoDate: getDefaultTomorrowDemo(),
        userType: "new_user",
        paymentMode: "UPI / QR",
        wonDate: new Date().toISOString().split("T")[0],
      },
    ]);
    setShowLeadDrop(false);
  }

  function handleCreateAsNewCustomer() {
    const query = leadSearch.trim();
    const digitsOnly = query.replace(/\D/g, "");
    if (digitsOnly.length >= 7) {
      setPhoneNumber(digitsOnly);
    } else if (query) {
      setCompanyName(query);
    }
    setLeadId("");
    setShowLeadDrop(false);
  }

  // Commercials Management Handlers
  function handleAddCommercial(defaultService?: string) {
    const usedServices = commercials.map((c) => c.serviceType);
    const unusedService = selectedServices.find(
      (s) => !usedServices.includes(s)
    );
    const targetService =
      defaultService || unusedService || selectedServices[0] || "Bulk SMS";

    setCommercials((prev) => [
      ...prev,
      {
        serviceType: targetService,
        quantity: "0",
        quotedPrice: "0",
        stage: "quote_sent",
        closingDate: prev[0]?.closingDate || "",
        quoteSentDate: prev[0]?.quoteSentDate || new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split("T")[0],
        notes: "",
        contactBackDate: getDefaultNextDayFollowup(),
        demoDate: getDefaultTomorrowDemo(),
        userType: "new_user",
        paymentMode: "UPI / QR",
        wonDate: new Date().toISOString().split("T")[0],
      },
    ]);
    toast.success(`Added new commercial section for ${targetService}`);
  }

  function handleRemoveCommercial(index: number) {
    if (commercials.length <= 1) {
      toast.error("At least one commercial block is required");
      return;
    }
    setCommercials((prev) => prev.filter((_, idx) => idx !== index));
    toast.info("Commercial section removed");
  }

  function updateCommercial(
    index: number,
    field: keyof CommercialItem,
    value: string
  ) {
    setCommercials((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;

        const updated = { ...item, [field]: value };

        // Keep quantity/creditsToAdd and quotedPrice/originalAmount synchronized across all stages
        if (field === "quantity") {
          updated.creditsToAdd = value;
        } else if (field === "creditsToAdd") {
          updated.quantity = value;
        } else if (field === "quotedPrice") {
          updated.originalAmount = value;
        } else if (field === "originalAmount") {
          updated.quotedPrice = value;
        }

        // Keep productName in sync with Service Interest and apply matching customer portal ID if existing customer
        if (field === "serviceType") {
          updated.productName = value;
          if (!isEdit && customerHistory?.isExistingCustomer && updated.stage === "closed_won") {
            return applyCustomerHistoryToItem(updated, customerHistory, touchedFields, leadId);
          }
        }

        // If stage changes, initialize default dates and values dynamically
        if (field === "stage") {
          if (value === "demo_scheduled" && !updated.demoDate) {
            updated.demoDate = getDefaultTomorrowDemo();
          }
          if ((value === "demo_done" || value === "quote_sent") && !updated.contactBackDate) {
            updated.contactBackDate = getDefaultNextDayFollowup();
          }
          if (value === "quote_sent" && !updated.quoteSentDate) {
            updated.quoteSentDate = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split("T")[0];
          }
          if (value === "closed_won") {
            if (!updated.wonDate) updated.wonDate = new Date().toISOString().split("T")[0];
            if (!updated.executiveName) updated.executiveName = currentUser?.fullName || "Sales Executive";
            if (!updated.executiveEmail) updated.executiveEmail = currentUser?.email || "";
            if (!updated.userType) updated.userType = "new_user";
            if (!updated.paymentMode) updated.paymentMode = "Bank Transfer (NEFT/RTGS)";
            if (!updated.productName) updated.productName = updated.serviceType || "WhatsApp API";
            if (!updated.userId) updated.userId = leadId ? `TXT_${leadId.slice(0, 6).toUpperCase()}` : "";
            if (!updated.customerCompanyName) updated.customerCompanyName = companyName;
            if (!updated.customerName) updated.customerName = contactName;
            if (!updated.customerContactNumber) updated.customerContactNumber = phoneNumber;
            if (!(parseFloat(updated.creditsToAdd || "0") > 0) && parseFloat(updated.quantity || "0") > 0) {
              updated.creditsToAdd = updated.quantity;
            }
            if (!(parseFloat(updated.originalAmount || "0") > 0) && parseFloat(updated.quotedPrice || "0") > 0) {
              updated.originalAmount = updated.quotedPrice;
            }
            const base = parseFloat(updated.originalAmount || updated.quotedPrice || "0") || 0;
            updated.taxAmount = (base * 0.18).toFixed(2);
            updated.finalAmount = (base * 1.18).toFixed(2);

            if (!isEdit && customerHistory?.isExistingCustomer) {
              return applyCustomerHistoryToItem(updated, customerHistory, touchedFields, leadId);
            }
          } else {
            if (!(parseFloat(updated.quantity || "0") > 0) && parseFloat(updated.creditsToAdd || "0") > 0) {
              updated.quantity = updated.creditsToAdd || "0";
            }
            if (!(parseFloat(updated.quotedPrice || "0") > 0) && parseFloat(updated.originalAmount || "0") > 0) {
              updated.quotedPrice = updated.originalAmount || "0";
            }
          }
        }

        return updated;
      })
    );
  }

  // Totals calculations
  const totalQuotedValue = commercials.reduce(
    (sum, c) => sum + (parseFloat(c.quotedPrice) || 0),
    0
  );
  const totalCredits = commercials.reduce(
    (sum, c) => sum + (parseInt(c.quantity) || 0),
    0
  );

  async function handleSave() {
    if (!leadId && !phoneNumber.trim()) {
      toast.error("Please enter a phone number or select an existing lead");
      return;
    }

    if (selectedServices.length === 0) {
      toast.error("Please select at least one interested service");
      return;
    }

    // Validate all commercials dynamically per selected stage
    for (let i = 0; i < commercials.length; i++) {
      const c = commercials[i];
      if (!c.serviceType) {
        toast.error(`Please select a service for Commercial #${i + 1}`);
        return;
      }

      if (c.stage === "demo_scheduled") {
        if (!c.demoDate) {
          toast.error(`Please select Demo Scheduled Date & Time for Package #${i + 1}`);
          return;
        }
      } else if (c.stage === "demo_done" || c.stage === "quote_sent") {
        if (!c.quantity || parseInt(c.quantity) <= 0) {
          toast.error(`Please specify Quantity for Package #${i + 1}`);
          return;
        }
        if (c.quotedPrice === "" || isNaN(parseFloat(c.quotedPrice))) {
          toast.error(`Please specify Amount for Package #${i + 1}`);
          return;
        }
        if (!c.contactBackDate) {
          toast.error(`Please set contact back date for Package #${i + 1}`);
          return;
        }
      } else if (c.stage === "payment_pending") {
        if (!c.quantity || parseInt(c.quantity) <= 0) {
          toast.error(`Please specify Quantity for Package #${i + 1}`);
          return;
        }
        if (!c.quotedPrice || parseFloat(c.quotedPrice) <= 0) {
          toast.error(`Please specify Base Amount for Package #${i + 1}`);
          return;
        }
      } else if (c.stage === "closed_won") {
        if (!c.executiveEmail) {
          toast.error(`Executive Email ID is required for Closed Won in Package #${i + 1}`);
          return;
        }
        if (!c.userId) {
          toast.error(`Client Portal User ID is required for Closed Won in Package #${i + 1}`);
          return;
        }
        if (!c.customerEmail) {
          toast.error(`Customer Email ID is required for Closed Won in Package #${i + 1}`);
          return;
        }
        if (!c.utrReference || !c.utrReference.trim()) {
          toast.error(`UTR / Bank Reference is required for Closed Won in Package #${i + 1}`);
          return;
        }
        if (!c.paymentScreenshotUrl || !c.paymentScreenshotUrl.trim()) {
          toast.error(`Payment Screenshot upload is required for Closed Won in Package #${i + 1}`);
          return;
        }
      } else if (c.stage === "closed_lost") {
        if (!c.lostReason) {
          toast.error(`Please select a Lost Reason for Package #${i + 1}`);
          return;
        }
      }
    }

    if (commercials[0]?.stage === "closed_won" && isSplitDeal) {
      if (!partnerRepId) {
        toast.error("Please select the 2nd Rep to split this deal with.");
        return;
      }
      if (partnerRepId === (primaryRepId || currentUser?.id)) {
        toast.error("Split partner must be a different team member.");
        return;
      }
      const pPct = parseFloat(primarySplitPct);
      const sPct = parseFloat(partnerSplitPct);
      if (
        isNaN(pPct) ||
        isNaN(sPct) ||
        pPct <= 0 ||
        sPct <= 0 ||
        Math.abs(pPct + sPct - 100) > 0.05
      ) {
        toast.error("Split percentages must both be above 0% and total exactly 100%.");
        return;
      }
    }

    setSaving(true);
    try {
      const method = isEdit ? "PATCH" : "POST";
      const url = isEdit ? `/api/deals/${deal!.id}` : "/api/deals";

      const splitPayload =
        commercials[0]?.stage === "closed_won" && isSplitDeal
          ? {
              enabled: true,
              primaryRepId: primaryRepId || currentUser?.id || null,
              primaryPercentage: parseFloat(primarySplitPct),
              partnerRepId,
              partnerPercentage: parseFloat(partnerSplitPct),
            }
          : { enabled: false };

      const firstC = commercials[0];
      const payload = isEdit
        ? {
            stage: firstC.stage,
            splitConfig: splitPayload,
            closingNotes: firstC.notes || firstC.demoNotes || firstC.demoFeedback || firstC.lostRemarks || null,
            quotedPrice: parseFloat(firstC.originalAmount || firstC.quotedPrice) || 0,
            originalAmount: firstC.originalAmount || firstC.quotedPrice,
            taxAmount: firstC.taxAmount,
            tds: firstC.tds,
            finalAmount: firstC.finalAmount,
            expectedClosingDate:
              firstC.stage === "closed_won" && firstC.wonDate
                ? firstC.wonDate
                : firstC.closingDate || null,
            serviceType: firstC.serviceType,
            quantity: parseInt(firstC.quantity) || 0,
            contactName: contactName.trim() || null,
            companyName: companyName.trim() || null,
            phoneNumber: phoneNumber.trim() || null,
            address: address.trim() || null,
            demoDate: firstC.demoDate,
            meetingLink: firstC.meetingLink,
            quoteSentDate: firstC.quoteSentDate,
            contactBackDate: firstC.contactBackDate,
            decisionMakerName: firstC.decisionMakerName,
            demoNotes: firstC.demoNotes,
            followupChannel: firstC.followupChannel,
            demoFeedback: firstC.demoFeedback,
            paymentMode: firstC.paymentMode,
            paymentDueDate: firstC.paymentDueDate || firstC.closingDate,
            lostReason: firstC.lostReason,
            competitorName: firstC.competitorName,
            recontactDate: firstC.recontactDate,
            lostRemarks: firstC.lostRemarks,
            wonDetails: firstC.stage === "closed_won" ? {
              executiveName: firstC.executiveName,
              executiveEmail: firstC.executiveEmail,
              wonDate: firstC.wonDate,
              userType: firstC.userType,
              paymentMode: firstC.paymentMode,
              productName: firstC.productName,
              productDescription: firstC.productDescription,
              creditsToAdd: firstC.creditsToAdd || firstC.quantity,
              userId: firstC.userId,
              customerCompanyName: firstC.customerCompanyName || companyName,
              customerName: firstC.customerName || contactName,
              customerContactNumber: firstC.customerContactNumber || phoneNumber,
              customerEmail: firstC.customerEmail,
              originalAmount: firstC.originalAmount || firstC.quotedPrice,
              taxAmount: firstC.taxAmount,
              tds: firstC.tds,
              finalAmount: firstC.finalAmount,
              gstinNumber: firstC.gstinNumber,
              utrReference: firstC.utrReference,
              paymentScreenshotUrl: firstC.paymentScreenshotUrl,
            } : undefined,
            additionalCommercials: commercials.slice(1).map((c) => ({
              serviceType: c.serviceType,
              quantity: parseInt(c.quantity) || 0,
              quotedPrice: parseFloat(c.quotedPrice) || 0,
              stage: c.stage,
              expectedClosingDate:
                c.stage === "closed_won" && c.wonDate
                  ? c.wonDate
                  : c.closingDate || null,
              closingNotes: c.notes || c.demoNotes || c.demoFeedback || c.lostRemarks || null,
            })),
          }
        : {
            leadId: leadId || undefined,
            phoneNumber: phoneNumber.trim(),
            contactName: contactName.trim() || null,
            companyName: companyName.trim() || null,
            address: address.trim() || null,
            serviceType: selectedServices.join(", "),
            splitConfig: splitPayload,
            commercials: commercials.map((c) => ({
              serviceType: c.serviceType,
              quantity: parseInt(c.quantity) || 0,
              quotedPrice: parseFloat(c.quotedPrice) || 0,
              stage: c.stage,
              expectedClosingDate:
                c.stage === "closed_won" && c.wonDate
                  ? c.wonDate
                  : c.closingDate || null,
              closingNotes: c.notes || c.demoNotes || c.demoFeedback || c.lostRemarks || null,
              demoDate: c.demoDate,
              meetingLink: c.meetingLink,
              quoteSentDate: c.quoteSentDate,
              contactBackDate: c.contactBackDate,
              recontactDate: c.recontactDate,
              lostRemarks: c.lostRemarks,
              executiveName: c.executiveName,
              executiveEmail: c.executiveEmail,
              wonDate: c.wonDate,
              productName: c.productName,
              productDescription: c.productDescription,
              customerCompanyName: c.customerCompanyName,
              customerName: c.customerName,
              customerContactNumber: c.customerContactNumber,
              customerEmail: c.customerEmail,
              userType: c.userType,
              userId: c.userId,
              creditsToAdd: c.creditsToAdd,
              originalAmount: c.originalAmount,
              taxAmount: c.taxAmount,
              tds: c.tds,
              finalAmount: c.finalAmount,
              paymentMode: c.paymentMode,
              gstinNumber: c.gstinNumber,
              utrReference: c.utrReference,
              paymentScreenshotUrl: c.paymentScreenshotUrl,
            })),
          };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save deal");
        return;
      }

      toast.success(
        isEdit
          ? "Deal updated successfully ✅"
          : `Deal created (${commercials.length} package${commercials.length > 1 ? "s" : ""}) ✅`
      );
      onSaved();
    } catch {
      toast.error("Network error saving deal");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deal) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/deals/${deal.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to delete deal");
        return;
      }
      toast.success("Deal deleted from pipeline ✅");
      onSaved();
    } catch {
      toast.error("Network error deleting deal");
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-2xs animate-in fade-in duration-200">
      <div className="bg-[var(--bg-surface-1)] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto border border-[var(--border-hairline)] flex flex-col relative">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-hairline)] sticky top-0 bg-white/95 backdrop-blur-xs z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] transition"
              title="Close modal (Esc)"
              aria-label="Close modal"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-[var(--text-primary)] text-lg">
                  {isEdit
                    ? canEdit
                      ? "Edit Deal Pipeline"
                      : "Deal Details (View Only)"
                    : "Create New Deal"}
                </h3>
                {isEdit && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      canEdit
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    }`}
                  >
                    {canEdit ? "Authorized to Edit" : "View Only"}
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {isEdit
                  ? canEdit
                    ? "Modify commercial values, package stages, or manage pipeline details."
                    : "View deal details."
                  : "Select pipeline stage to dynamically adjust required commercial, demo, and onboarding fields."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-secondary)] p-1.5 rounded-lg hover:bg-[var(--bg-surface-2)] transition hidden sm:inline-flex"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Section 1: Customer Identification & Auto-Fill */}
          <div className="bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[var(--accent)]" />
                <h4 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider">
                  Customer & Lead Search
                </h4>
              </div>
              {leadId ? (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100/80 border border-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Existing Lead Linked
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={handleClearLead}
                      className="text-[11px] text-rose-600 hover:underline font-medium"
                    >
                      Unlink
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  New Customer Entry
                </span>
              )}
            </div>

            {/* Live Autocomplete Search Input */}
            <div className="relative">
              <div className="relative">
                <input
                  type="text"
                  value={leadSearch}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  onFocus={() => {
                    if (canEdit && leadOptions.length > 0) setShowLeadDrop(true);
                  }}
                  disabled={!canEdit}
                  placeholder="Type name, company, or phone number to auto-fill..."
                  className="w-full pl-9 pr-8 py-2.5 bg-[var(--bg-surface-1)] border border-slate-300 rounded-lg text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] shadow-2xs font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                />
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-3" />
                {isSearching ? (
                  <div className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin absolute right-3 top-3" />
                ) : leadSearch ? (
                  <button
                    type="button"
                    onClick={handleClearLead}
                    className="text-[var(--text-muted)] hover:text-[var(--text-secondary)] absolute right-3 top-3"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : null}
              </div>

              {/* Suggestions Dropdown */}
              {showLeadDrop && (
                <div className="absolute top-full left-0 right-0 bg-[var(--bg-surface-1)] border border-[var(--border-hairline)] rounded-xl shadow-xl z-30 mt-1 max-h-64 overflow-y-auto divide-y divide-[var(--border-hairline)]">
                  {leadOptions.length > 0 ? (
                    <>
                      <div className="px-3 py-1.5 bg-[var(--bg-surface-2)] text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                        Matching Leads ({leadOptions.length}) - Click to auto-fill
                      </div>
                      {leadOptions.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => handleSelectLead(l)}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/70 transition flex items-center justify-between group"
                        >
                          <div>
                            <p className="font-semibold text-sm text-[var(--text-primary)] group-hover:text-[var(--accent-hover)]">
                              {l.companyName || l.contactName || "Unnamed Lead"}
                            </p>
                            <p className="text-xs text-[var(--text-muted)] flex items-center gap-2 mt-0.5">
                              <span className="font-mono text-emerald-700 font-medium">
                                📞 {l.phoneNumber}
                              </span>
                              {l.contactName && l.companyName && (
                                <span className="text-[var(--text-muted)]">• {l.contactName}</span>
                              )}
                              {l.businessVertical && (
                                <span className="bg-[var(--bg-surface-2)] text-[var(--text-secondary)] px-1.5 py-0.2 rounded text-[10px]">
                                  {l.businessVertical}
                                </span>
                              )}
                            </p>
                            {l.serviceType && (
                              <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate max-w-sm">
                                Interested in:{" "}
                                <span className="text-[var(--text-secondary)]">{l.serviceType}</span>
                              </p>
                            )}
                          </div>
                          <span className="text-xs font-semibold text-[var(--accent)] opacity-0 group-hover:opacity-100 transition shrink-0 ml-2">
                            Select ↵
                          </span>
                        </button>
                      ))}
                    </>
                  ) : (
                    <div className="p-4 text-center">
                      <p className="text-xs text-[var(--text-muted)]">
                        No leads found matching &ldquo;{leadSearch}&rdquo;
                      </p>
                    </div>
                  )}

                  <div className="p-2 bg-[var(--bg-surface-2)]">
                    <button
                      type="button"
                      onClick={handleCreateAsNewCustomer}
                      className="w-full text-left px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-100/60 rounded-lg flex items-center gap-1.5 transition"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Add &ldquo;{leadSearch}&rdquo; as a brand new customer details
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Customer Details Inputs */}
            <div className="pt-2 border-t border-[var(--border-hairline)]">
              <p className="text-[11px] font-semibold text-[var(--text-secondary)] mb-2.5 flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                Customer Dossier Details {leadId && "(Editable for this deal)"}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                    Phone Number <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="e.g. 9876543210"
                      required
                      disabled={!canEdit}
                      className="w-full pl-8 pr-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs font-mono outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)] disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                    />
                    <Phone className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2.5" />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                    Contact Person Name
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="e.g. Dr. Rajesh Sharma"
                      disabled={!canEdit}
                      className="w-full pl-8 pr-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                    />
                    <User className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2.5" />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                    Company / Organization
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Apex Health Diagnostic"
                      disabled={!canEdit}
                      className="w-full pl-8 pr-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                    />
                    <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2.5" />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                    Address / Location / City
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="e.g. Indiranagar, Bangalore"
                      disabled={!canEdit}
                      className="w-full pl-8 pr-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] text-[var(--text-primary)] disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                    />
                    <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2.5" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Multi-Select Service Interests (No Custom) */}
          <div className="bg-emerald-50/40 border border-emerald-200/80 rounded-xl p-4">
            <MultiServiceSelect
              disabled={!canEdit}
              selectedServices={selectedServices}
              onChange={(services) => {
                setSelectedServices(services);
                if (services.length > 0 && commercials.length === 1 && !commercials[0].quantity) {
                  setCommercials([{ ...commercials[0], serviceType: services[0] }]);
                }
              }}
              label="Interested Services (Multiple selection & add/remove)"
              required
              placeholder="+ Add service interest (WhatsApp, SMS, RCS...)"
            />
          </div>

          {/* Section 3: Dynamic Deal Commercials & Pipeline Stage */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Deal Commercials & Pipeline Stage
                  {commercials.length > 1 && (
                    <span className="text-[10px] text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full font-semibold">
                      {commercials.length} Packages
                    </span>
                  )}
                </h4>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Fields change dynamically based on the selected pipeline stage.
                </p>
              </div>

              {/* Quick shortcut pills to add commercials for unassigned services */}
              {canEdit && selectedServices.some(
                (s) => !commercials.map((c) => c.serviceType).includes(s)
              ) && (
                <div className="hidden sm:flex items-center gap-1 text-[11px]">
                  <span className="text-[var(--text-muted)]">Quick add:</span>
                  {selectedServices
                    .filter((s) => !commercials.map((c) => c.serviceType).includes(s))
                    .map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => handleAddCommercial(s)}
                        className="px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition font-medium"
                      >
                        + {s}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Render Commercial Package Blocks */}
            <div className="space-y-5">
              {commercials.map((item, idx) => {
                const currentStageInfo = STAGES.find((s) => s.value === item.stage) || STAGES[2];
                const StageIcon = currentStageInfo.icon;

                return (
                  <div
                    key={idx}
                    className="bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-xl p-4 space-y-4 shadow-2xs relative transition-all"
                  >
                    {/* Header: Package Number, Service badge & Remove */}
                    <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <h5 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wide">
                          Commercial Package #{idx + 1}
                        </h5>
                        <span className="text-[11px] font-semibold text-emerald-900 bg-emerald-100/90 border border-emerald-300 px-2.5 py-0.5 rounded-full">
                          {item.serviceType || "Select Service"}
                        </span>
                      </div>

                      {canEdit && commercials.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCommercial(idx)}
                          className="text-xs text-rose-600 hover:text-rose-800 font-semibold flex items-center gap-1 hover:bg-rose-50 px-2 py-1 rounded-lg transition"
                          title="Remove this commercial package"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}
                    </div>

                    {/* Stage & Target Service Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Pipeline Stage Dropdown */}
                      <div>
                        <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                          Pipeline Stage <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <select
                            value={item.stage}
                            onChange={(e) => updateCommercial(idx, "stage", e.target.value)}
                            disabled={!canEdit}
                            className="w-full pl-9 pr-3 py-2 bg-[var(--bg-surface-1)] border-2 border-emerald-600/40 focus:border-emerald-600 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-bold text-[var(--text-primary)] cursor-pointer shadow-2xs disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed disabled:border-gray-300"
                          >
                            {STAGES.map((s) => (
                              <option key={s.value} value={s.value}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                          <StageIcon className="w-4 h-4 text-emerald-700 absolute left-2.5 top-2.5 pointer-events-none" />
                        </div>
                      </div>

                      {/* Respective Service Selection */}
                      <div>
                        <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                          Respective Service Interest <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={item.serviceType}
                          onChange={(e) => updateCommercial(idx, "serviceType", e.target.value)}
                          disabled={!canEdit}
                          className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium text-[var(--text-primary)] disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                        >
                          <option value="" disabled>
                            Select Product / Service...
                          </option>
                          {item.serviceType &&
                            !selectedServices.includes(item.serviceType) &&
                            !catalogServices.includes(item.serviceType) && (
                              <option value={item.serviceType}>{item.serviceType}</option>
                            )}
                          {selectedServices.length > 0 && (
                            <optgroup label="Selected Interested Services">
                              {selectedServices.map((svc) => (
                                <option key={svc} value={svc}>
                                  ⭐ {svc}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {catalogGroups.map((group) => {
                            const remaining = group.items.filter(
                              (s) => !selectedServices.includes(s.name)
                            );
                            if (remaining.length === 0) return null;
                            return (
                              <optgroup key={group.groupLabel} label={group.groupLabel}>
                                {remaining.map((svc) => (
                                  <option key={svc.id} value={svc.name}>
                                    {svc.name}
                                  </option>
                                ))}
                              </optgroup>
                            );
                          })}
                        </select>
                      </div>
                    </div>

                    {/* DYNAMIC STAGE FIELDS */}

                    {/* 1. STAGE: DEMO SCHEDULED */}
                    {item.stage === "demo_scheduled" && (
                      <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-4 space-y-3 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-purple-900 uppercase tracking-wide flex items-center gap-1.5">
                            <Video className="w-4 h-4 text-purple-600" />
                            Demo Scheduled Requirements
                          </span>
                          <span className="text-[10px] text-purple-700 bg-purple-100 px-2 py-0.5 rounded-full font-medium">
                            Auto-syncs with Agenda Task
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Demo Date & Time <span className="text-rose-500">*</span>
                            </label>
                            <DateTime12hInput
                              value={item.demoDate || ""}
                              onChange={(val) => updateCommercial(idx, "demoDate", val)}
                              required
                              disabled={!canEdit}
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Meeting Link (Google Meet / Zoom URL)
                            </label>
                            <input
                              type="url"
                              value={item.meetingLink || ""}
                              onChange={(e) => updateCommercial(idx, "meetingLink", e.target.value)}
                              placeholder="https://meet.google.com/abc-defg-hij"
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-purple-500 font-mono text-[var(--text-primary)] disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Key Decision Maker / Attendee
                            </label>
                            <input
                              type="text"
                              value={item.decisionMakerName ?? contactName ?? ""}
                              onChange={(e) => updateCommercial(idx, "decisionMakerName", e.target.value)}
                              placeholder="e.g. Dr. Rajesh Sharma (Director)"
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Target Credits / Volume Discussed
                            </label>
                            <input
                              type="number"
                              value={item.quantity}
                              onChange={(e) => updateCommercial(idx, "quantity", e.target.value)}
                              placeholder="e.g. 50000"
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-purple-500 font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                            Demo Agenda & Features to Demonstrate
                          </label>
                          <textarea
                            value={item.demoNotes || item.notes || ""}
                            onChange={(e) => {
                              updateCommercial(idx, "demoNotes", e.target.value);
                              updateCommercial(idx, "notes", e.target.value);
                            }}
                            rows={2}
                            placeholder="WhatsApp Business API walkthrough, template approvals, auto-reply chatbot, CRM integration..."
                            disabled={!canEdit}
                            className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-purple-500 resize-none text-[var(--text-primary)] disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>
                    )}

                    {/* 2. STAGE: DEMO DONE */}
                    {item.stage === "demo_done" && (
                      <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-4 space-y-3 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-teal-900 uppercase tracking-wide flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-teal-600" />
                            Demo Done — Follow-Up & Commercials
                          </span>
                          <span className="text-[10px] text-teal-800 bg-teal-100 px-2 py-0.5 rounded-full font-medium">
                            Default: Next Day 11:00 AM
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              When to Contact Back for Update? <span className="text-rose-500">*</span>
                            </label>
                            <DateTime12hInput
                              value={item.contactBackDate || getDefaultNextDayFollowup()}
                              onChange={(val) => updateCommercial(idx, "contactBackDate", val)}
                              required
                              disabled={!canEdit}
                            />
                            <p className="text-[10px] text-teal-700 mt-1">
                              ⚡ Automatically scheduled for next business day at 11:00 AM.
                            </p>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Follow-Up Channel
                            </label>
                            <select
                              value={item.followupChannel || "phone"}
                              onChange={(e) => updateCommercial(idx, "followupChannel", e.target.value)}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-teal-500 font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            >
                              <option value="phone">📞 Phone Call</option>
                              <option value="whatsapp">💬 WhatsApp Message</option>
                              <option value="email">📧 Email Follow-up</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Credits / Volume Discussed <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              value={item.quantity}
                              onChange={(e) => updateCommercial(idx, "quantity", e.target.value)}
                              placeholder="e.g. 25000"
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-teal-500 font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Original Amount (₹ Base) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.originalAmount || item.quotedPrice || ""}
                              onChange={(e) => {
                                const orig = e.target.value;
                                const num = parseFloat(orig) || 0;
                                const tax = (num * 0.18).toFixed(2);
                                const tdsVal = parseFloat(item.tds || "0") || 0;
                                const finalVal = Math.max(0, num + parseFloat(tax) - tdsVal).toFixed(2);
                                updateCommercial(idx, "originalAmount", orig);
                                updateCommercial(idx, "quotedPrice", orig);
                                updateCommercial(idx, "taxAmount", tax);
                                updateCommercial(idx, "finalAmount", finalVal);
                              }}
                              placeholder="e.g. 15000"
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-teal-500 font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              GST Amount (₹ 18%)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.taxAmount ?? (parseFloat(item.originalAmount || item.quotedPrice || "0") * 0.18).toFixed(2)}
                              onChange={(e) => {
                                const tax = e.target.value;
                                const orig = parseFloat(item.originalAmount || item.quotedPrice || "0") || 0;
                                const tdsVal = parseFloat(item.tds || "0") || 0;
                                const finalVal = Math.max(0, orig + (parseFloat(tax) || 0) - tdsVal).toFixed(2);
                                updateCommercial(idx, "taxAmount", tax);
                                updateCommercial(idx, "finalAmount", finalVal);
                              }}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-teal-500 font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-teal-900 mb-1 block">
                              Final Amount (Incl. GST) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.finalAmount ?? (parseFloat(item.originalAmount || item.quotedPrice || "0") * 1.18).toFixed(2)}
                              onChange={(e) => updateCommercial(idx, "finalAmount", e.target.value)}
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-teal-100/70 border border-teal-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-teal-500 font-mono font-bold text-teal-950 disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                            Client Feedback & Discussion Points During Demo
                          </label>
                          <textarea
                            value={item.demoFeedback || item.notes || ""}
                            onChange={(e) => {
                              updateCommercial(idx, "demoFeedback", e.target.value);
                              updateCommercial(idx, "notes", e.target.value);
                            }}
                            rows={2}
                            placeholder="Client positive on WhatsApp API, asked to share formal quote for 25k credits with SLA details..."
                            disabled={!canEdit}
                            className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-teal-500 resize-none text-[var(--text-primary)] disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>
                    )}

                    {/* 3. STAGE: QUOTE SENT */}
                    {item.stage === "quote_sent" && (
                      <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-3 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-amber-900 uppercase tracking-wide flex items-center gap-1.5">
                            <FileText className="w-4 h-4 text-amber-600" />
                            Quote Sent — Commercials & Contact Back
                          </span>
                          <span className="text-[10px] text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full font-medium">
                            Default Contact: Next Day 11:00 AM
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Services Quantity (Credits) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              value={item.quantity}
                              onChange={(e) => updateCommercial(idx, "quantity", e.target.value)}
                              placeholder="e.g. 50000"
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Original Amount (₹ Base) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.originalAmount || item.quotedPrice || ""}
                              onChange={(e) => {
                                const orig = e.target.value;
                                const num = parseFloat(orig) || 0;
                                const tax = (num * 0.18).toFixed(2);
                                const tdsVal = parseFloat(item.tds || "0") || 0;
                                const finalVal = Math.max(0, num + parseFloat(tax) - tdsVal).toFixed(2);
                                updateCommercial(idx, "originalAmount", orig);
                                updateCommercial(idx, "quotedPrice", orig);
                                updateCommercial(idx, "taxAmount", tax);
                                updateCommercial(idx, "finalAmount", finalVal);
                              }}
                              placeholder="e.g. 25000"
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Tax Amount (₹ 18% GST) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.taxAmount ?? (parseFloat(item.originalAmount || item.quotedPrice || "0") * 0.18).toFixed(2)}
                              onChange={(e) => {
                                const tax = e.target.value;
                                const orig = parseFloat(item.originalAmount || item.quotedPrice || "0") || 0;
                                const tdsVal = parseFloat(item.tds || "0") || 0;
                                const finalVal = Math.max(0, orig + (parseFloat(tax) || 0) - tdsVal).toFixed(2);
                                updateCommercial(idx, "taxAmount", tax);
                                updateCommercial(idx, "finalAmount", finalVal);
                              }}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              TDS (₹ Deducted if any)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.tds || "0"}
                              onChange={(e) => {
                                const tdsVal = e.target.value;
                                const orig = parseFloat(item.originalAmount || item.quotedPrice || "0") || 0;
                                const tax = parseFloat(item.taxAmount ?? (orig * 0.18).toFixed(2)) || 0;
                                const finalVal = Math.max(0, orig + tax - (parseFloat(tdsVal) || 0)).toFixed(2);
                                updateCommercial(idx, "tds", tdsVal);
                                updateCommercial(idx, "finalAmount", finalVal);
                              }}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-amber-900 mb-1 block">
                              Final Amount (Incl. Tax - TDS) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={item.finalAmount ?? (parseFloat(item.originalAmount || item.quotedPrice || "0") * 1.18).toFixed(2)}
                              onChange={(e) => updateCommercial(idx, "finalAmount", e.target.value)}
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-amber-100/70 border border-amber-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 font-mono font-bold text-amber-950 disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Quotation Sent Date <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="date"
                              value={item.quoteSentDate || new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split("T")[0]}
                              onChange={(e) => updateCommercial(idx, "quoteSentDate", e.target.value)}
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Quote Validity / Expected Close Date
                            </label>
                            <input
                              type="date"
                              value={item.closingDate}
                              onChange={(e) => updateCommercial(idx, "closingDate", e.target.value)}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Contact Back Date for Update <span className="text-rose-500">*</span>
                            </label>
                            <DateTime12hInput
                              value={item.contactBackDate || getDefaultNextDayFollowup()}
                              onChange={(val) => updateCommercial(idx, "contactBackDate", val)}
                              required
                              disabled={!canEdit}
                            />
                            <p className="text-[10px] text-amber-700 mt-1">
                              ⚡ Default: Next business day at 11:00 AM for quotation follow-up.
                            </p>
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                            Quotation Terms & Negotiation Notes
                          </label>
                          <textarea
                            value={item.notes}
                            onChange={(e) => updateCommercial(idx, "notes", e.target.value)}
                            rows={2}
                            placeholder="Official quote PDF sent on WhatsApp/Email. Promised volume pricing 26p/WA message if closed this week..."
                            disabled={!canEdit}
                            className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-amber-500 resize-none text-[var(--text-primary)] disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>
                    )}

                    {/* 4. STAGE: PAYMENT PENDING */}
                    {item.stage === "payment_pending" && (
                      <div className="bg-orange-50/70 border border-orange-200 rounded-xl p-4 space-y-3 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-orange-900 uppercase tracking-wide flex items-center gap-1.5">
                            <DollarSign className="w-4 h-4 text-orange-600" />
                            Payment Pending — Service Commercials & Due Date
                          </span>
                          <span className="text-[10px] text-orange-800 bg-orange-100 px-2 py-0.5 rounded-full font-medium">
                            Awaiting Transfer
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Services Quantity (Credits) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              value={item.quantity}
                              onChange={(e) => updateCommercial(idx, "quantity", e.target.value)}
                              placeholder="e.g. 50000"
                              required
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-orange-500 font-mono"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Original Amount (₹ Base) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              value={item.quotedPrice}
                              onChange={(e) => updateCommercial(idx, "quotedPrice", e.target.value)}
                              placeholder="e.g. 20000"
                              required
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-orange-500 font-mono"
                            />
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Expected Payment Mode <span className="text-rose-500">*</span>
                            </label>
                            <select
                              value={item.paymentMode || "UPI / QR"}
                              onChange={(e) => updateCommercial(idx, "paymentMode", e.target.value)}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-orange-500 font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            >
                              <option value="UPI / QR">UPI / QR Code</option>
                              <option value="Bank Transfer (NEFT/RTGS)">Bank Transfer (NEFT / RTGS)</option>
                              <option value="Credit/Debit Card">Credit / Debit Card</option>
                              <option value="Net Banking">Net Banking</option>
                              <option value="Cheque">Cheque</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                              Payment Due Date <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="date"
                              value={item.closingDate || new Date().toISOString().split("T")[0]}
                              onChange={(e) => updateCommercial(idx, "closingDate", e.target.value)}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-orange-500 font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>

                        {/* GST breakdown */}
                        <div className="bg-white/90 border border-orange-200 rounded-lg p-2.5 flex items-center justify-between text-xs">
                          <div>
                            <span className="text-[var(--text-muted)]">Base:</span>{" "}
                            <strong className="text-[var(--text-primary)]">
                              ₹{parseFloat(item.quotedPrice || "0").toLocaleString("en-IN")}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[var(--text-muted)]">+ 18% GST:</span>{" "}
                            <strong className="text-[var(--text-primary)]">
                              ₹{(parseFloat(item.quotedPrice || "0") * 0.18).toLocaleString("en-IN")}
                            </strong>
                          </div>
                          <div className="text-orange-950 font-bold">
                            <span>Total Payable:</span>{" "}
                            <span className="text-emerald-700 font-mono">
                              ₹{(parseFloat(item.quotedPrice || "0") * 1.18).toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-[var(--text-secondary)] mb-1 block">
                            Payment Follow-up / Release Remarks
                          </label>
                          <textarea
                            value={item.notes}
                            onChange={(e) => updateCommercial(idx, "notes", e.target.value)}
                            rows={2}
                            placeholder="Proforma invoice shared. Finance person confirmed NEFT will be initiated by 2 PM..."
                            className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-orange-500 resize-none text-[var(--text-primary)]"
                          />
                        </div>
                      </div>
                    )}

                    {/* 5. STAGE: CLOSED WON (19 Detailed Onboarding & Finance Fields) */}
                    {item.stage === "closed_won" && (
                      <div className="bg-emerald-50/80 border-2 border-emerald-300 rounded-xl p-4 space-y-4 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between border-b border-emerald-200 pb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="text-base">🏆</span>
                            <div>
                              <h5 className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                                Closed Won — Client Onboarding & Billing Dossier
                              </h5>
                              <p className="text-[11px] text-emerald-700">
                                Verify and complete the customer details below for activation.
                              </p>
                            </div>
                          </div>
                          <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-full">
                            Operations Approval Queue
                          </span>
                        </div>

                        {!isEdit && customerHistory?.isExistingCustomer && idx === 0 && (
                          <div className="bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 text-[11px] text-sky-900 flex items-start gap-2">
                            <span className="shrink-0">🔄</span>
                            <div>
                              <strong>Existing Recharge Customer Detected</strong> — User Type, Portal User ID (for matching service), Customer Email, and GSTIN were auto-filled from prior billing records. You can edit any field below if needed.
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          {/* 1. Executive Name */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Executive Name
                            </label>
                            <input
                              type="text"
                              value={item.executiveName ?? (isEdit ? (deal?.rep?.fullName || "") : (currentUser?.fullName || ""))}
                              onChange={(e) => updateCommercial(idx, "executiveName", e.target.value)}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 2. *Executive Email ID */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              *Executive Email ID <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="email"
                              value={item.executiveEmail ?? (isEdit ? (deal?.rep?.email || "") : (currentUser?.email || ""))}
                              onChange={(e) => updateCommercial(idx, "executiveEmail", e.target.value)}
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 3. Date */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Date <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="date"
                              value={item.wonDate || new Date().toISOString().split("T")[0]}
                              onChange={(e) => updateCommercial(idx, "wonDate", e.target.value)}
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 4. User Type */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              User Type <span className="text-rose-500">*</span>
                            </label>
                            <select
                              value={item.userType || "new_user"}
                              onChange={(e) => {
                                markFieldTouched("userType");
                                updateCommercial(idx, "userType", e.target.value);
                              }}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            >
                              <option value="new_user">New User</option>
                              <option value="existing_user">Existing User (Top-up)</option>
                            </select>
                          </div>

                          {/* 5. Payment Mode */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Payment Mode <span className="text-rose-500">*</span>
                            </label>
                            <select
                              value={item.paymentMode || "Bank Transfer (NEFT/RTGS)"}
                              onChange={(e) => updateCommercial(idx, "paymentMode", e.target.value)}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            >
                              <option value="Bank Transfer (NEFT/RTGS)">Bank Transfer (NEFT / RTGS)</option>
                              <option value="UPI / QR">UPI / QR Code</option>
                              <option value="Credit/Debit Card">Credit / Debit Card</option>
                              <option value="Net Banking">Net Banking</option>
                              <option value="Cheque">Cheque</option>
                              <option value="Payment Gateway">Payment Gateway</option>
                            </select>
                          </div>

                          {/* 6. Product / Service Name (from Company Catalog) */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Product / Service <span className="text-rose-500">*</span>
                            </label>
                            {catalogServices.length > 0 ? (
                              <select
                                value={item.productName ?? (item.serviceType || catalogServices[0] || "")}
                                onChange={(e) => updateCommercial(idx, "productName", e.target.value)}
                                required
                                disabled={!canEdit}
                                className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                              >
                                {item.productName && !catalogServices.includes(item.productName) && (
                                  <option value={item.productName}>{item.productName}</option>
                                )}
                                {catalogGroups.length > 0
                                  ? catalogGroups.map((grp) => (
                                      <optgroup key={grp.groupLabel} label={grp.groupLabel}>
                                        {grp.items.map((catItem) => (
                                          <option key={catItem.id} value={catItem.name}>
                                            {catItem.subcategory ? `${catItem.name} (${catItem.subcategory})` : catItem.name}
                                          </option>
                                        ))}
                                      </optgroup>
                                    ))
                                  : catalogServices.map((svc) => (
                                      <option key={svc} value={svc}>
                                        {svc}
                                      </option>
                                    ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={item.productName ?? (item.serviceType || "")}
                                onChange={(e) => updateCommercial(idx, "productName", e.target.value)}
                                placeholder="Enter company product or service"
                                required
                                disabled={!canEdit}
                                className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                              />
                            )}
                          </div>

                          {/* 7. Credits to be Added */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Credits to be Added <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              value={item.creditsToAdd || item.quantity || ""}
                              onChange={(e) => {
                                updateCommercial(idx, "creditsToAdd", e.target.value);
                                updateCommercial(idx, "quantity", e.target.value);
                              }}
                              placeholder="e.g. 50000"
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 8. User ID */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              User ID (Portal / Client Account ID) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={item.userId ?? (leadId ? `TXT_${leadId.slice(0, 6).toUpperCase()}` : "")}
                              onChange={(e) => {
                                markFieldTouched("userId");
                                updateCommercial(idx, "userId", e.target.value);
                              }}
                              placeholder="e.g. TXT_99021 or client portal username"
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono text-emerald-900 font-bold disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 9. Customer Company Name */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Customer Company Name
                            </label>
                            <input
                              type="text"
                              value={item.customerCompanyName ?? companyName}
                              onChange={(e) => updateCommercial(idx, "customerCompanyName", e.target.value)}
                              placeholder="Company name"
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 10. Customer Name */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Customer Name
                            </label>
                            <input
                              type="text"
                              value={item.customerName ?? contactName}
                              onChange={(e) => updateCommercial(idx, "customerName", e.target.value)}
                              placeholder="Customer contact person"
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 11. Customer Contact Number */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Customer Contact Number <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="tel"
                              value={item.customerContactNumber ?? phoneNumber}
                              onChange={(e) => updateCommercial(idx, "customerContactNumber", e.target.value)}
                              required
                              placeholder="e.g. 9876543210"
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 12. Customer Email ID */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Customer Email ID <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="email"
                              value={item.customerEmail || ""}
                              onChange={(e) => {
                                markFieldTouched("customerEmail");
                                updateCommercial(idx, "customerEmail", e.target.value);
                              }}
                              required
                              placeholder="billing@customercompany.com"
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 13. Product Descriptions */}
                          <div className="sm:col-span-2">
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Product Descriptions
                            </label>
                            <textarea
                              value={item.productDescription || ""}
                              onChange={(e) => updateCommercial(idx, "productDescription", e.target.value)}
                              rows={2}
                              placeholder="Detailed package specs, rate per message (e.g. 0.28/WA), green tick setup, DLT template registration included..."
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] resize-none text-[var(--text-primary)]"
                            />
                          </div>

                          {/* 14. Original Amount */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Original Amount (₹ Base) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              value={item.originalAmount || item.quotedPrice || ""}
                              onChange={(e) => {
                                const orig = e.target.value;
                                const num = parseFloat(orig) || 0;
                                const tax = (num * 0.18).toFixed(2);
                                const tdsVal = parseFloat(item.tds || "0") || 0;
                                const finalVal = Math.max(0, num + parseFloat(tax) - tdsVal).toFixed(2);
                                updateCommercial(idx, "originalAmount", orig);
                                updateCommercial(idx, "quotedPrice", orig);
                                updateCommercial(idx, "taxAmount", tax);
                                updateCommercial(idx, "finalAmount", finalVal);
                              }}
                              placeholder="e.g. 50000"
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono font-bold disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 15. Tax Amount */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Tax Amount (₹ 18% GST)
                            </label>
                            <input
                              type="number"
                              value={item.taxAmount ?? (parseFloat(item.originalAmount || item.quotedPrice || "0") * 0.18).toFixed(2)}
                              onChange={(e) => {
                                const tax = e.target.value;
                                const orig = parseFloat(item.originalAmount || item.quotedPrice || "0") || 0;
                                const tdsVal = parseFloat(item.tds || "0") || 0;
                                const finalVal = Math.max(0, orig + (parseFloat(tax) || 0) - tdsVal).toFixed(2);
                                updateCommercial(idx, "taxAmount", tax);
                                updateCommercial(idx, "finalAmount", finalVal);
                              }}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-2)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 16. TDS */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              TDS (₹ Deducted if any)
                            </label>
                            <input
                              type="number"
                              value={item.tds ?? "0"}
                              onChange={(e) => {
                                const tdsVal = e.target.value;
                                const orig = parseFloat(item.originalAmount || item.quotedPrice || "0") || 0;
                                const tax = parseFloat(item.taxAmount || "0") || (orig * 0.18);
                                const finalVal = Math.max(0, orig + tax - (parseFloat(tdsVal) || 0)).toFixed(2);
                                updateCommercial(idx, "tds", tdsVal);
                                updateCommercial(idx, "finalAmount", finalVal);
                              }}
                              placeholder="0"
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 17. Final Amount */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Final Amount (₹ Total Received) <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="number"
                              value={item.finalAmount ?? (parseFloat(item.originalAmount || item.quotedPrice || "0") * 1.18).toFixed(2)}
                              onChange={(e) => updateCommercial(idx, "finalAmount", e.target.value)}
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-emerald-50/80 border border-emerald-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono font-bold text-emerald-900 disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 18. GSTIN Number */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              GSTIN Number (Optional)
                            </label>
                            <input
                              type="text"
                              value={item.gstinNumber || ""}
                              onChange={(e) => {
                                markFieldTouched("gstinNumber");
                                updateCommercial(idx, "gstinNumber", e.target.value.toUpperCase());
                              }}
                              placeholder="29AAAAA0000A1Z5"
                              maxLength={15}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 19. UTR / Bank Reference (Required) */}
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              UTR / Bank Reference <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={item.utrReference || ""}
                              onChange={(e) => updateCommercial(idx, "utrReference", e.target.value)}
                              placeholder="Enter UTR / Transaction ID / Bank Ref"
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-mono disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                          </div>

                          {/* 20. Payment Screenshot Upload (Required) */}
                          <div className="sm:col-span-2">
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Payment Screenshot <span className="text-rose-500">*</span>
                            </label>
                            {item.paymentScreenshotUrl && item.paymentScreenshotUrl !== "NA" ? (
                              <div className="flex items-center justify-between gap-3 p-2.5 bg-[var(--bg-surface-1)] border border-emerald-200 rounded-xl">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <a
                                    href={item.paymentScreenshotUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-12 h-12 rounded-lg border border-[var(--border-hairline)] overflow-hidden bg-[var(--bg-surface-2)] shrink-0 flex items-center justify-center"
                                  >
                                    <img
                                      src={item.paymentScreenshotUrl}
                                      alt="Payment screenshot"
                                      className="w-full h-full object-cover"
                                    />
                                  </a>
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                      Screenshot uploaded
                                    </p>
                                    <p className="text-[11px] text-[var(--text-muted)] truncate font-mono">
                                      {item.paymentScreenshotUrl}
                                    </p>
                                  </div>
                                </div>
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => updateCommercial(idx, "paymentScreenshotUrl", "")}
                                    className="px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 text-[11px] font-semibold hover:bg-rose-100 transition shrink-0 cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            ) : (
                              <label
                                className={`flex flex-col items-center justify-center gap-1.5 border-2 border-dashed rounded-xl p-4 text-center transition ${
                                  canEdit
                                    ? "cursor-pointer border-[var(--border-hairline)] hover:border-[var(--accent)] hover:bg-[var(--bg-surface-1)]"
                                    : "opacity-60 cursor-not-allowed border-[var(--border-hairline)]"
                                }`}
                              >
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,application/pdf"
                                  disabled={!canEdit || uploadingReceiptIdx === idx}
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handleReceiptUpload(idx, file);
                                    e.target.value = "";
                                  }}
                                  className="hidden"
                                />
                                {uploadingReceiptIdx === idx ? (
                                  <span className="text-xs font-semibold text-[var(--accent)]">
                                    Uploading screenshot...
                                  </span>
                                ) : (
                                  <>
                                    <Upload className="w-5 h-5 text-[var(--accent)]" />
                                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                                      Click to upload payment screenshot (JPG, PNG, WEBP, PDF)
                                    </span>
                                    <span className="text-[11px] text-[var(--text-muted)]">
                                      Max 10 MB • Stored in MinIO object storage
                                    </span>
                                  </>
                                )}
                              </label>
                            )}
                          </div>
                        </div>

                        {/* 2-Rep Percentage Split Allocation (on Primary Package) */}
                        {idx === 0 && (
                          <div className="bg-[var(--bg-surface-1)] border border-emerald-200 rounded-xl p-3.5 space-y-3 text-xs">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <p className="font-bold text-[var(--text-primary)]">
                                  Split Deal Revenue Between 2 Reps?
                                </p>
                                <p className="text-[11px] text-[var(--text-muted)]">
                                  Upon Ops Approval, deal & percentage revenue reflect on both reps&apos; dashboards and EOD reports.
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 bg-[var(--bg-surface-2)] p-1 rounded-lg w-fit shrink-0">
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => setIsSplitDeal(false)}
                                  className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                                    !isSplitDeal
                                      ? "bg-[var(--bg-surface-1)] text-emerald-700 shadow-2xs"
                                      : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                                  }`}
                                >
                                  No (100%)
                                </button>
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => {
                                    setIsSplitDeal(true);
                                    if (!primaryRepId && currentUser?.id) {
                                      setPrimaryRepId(currentUser.id);
                                    }
                                  }}
                                  className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                                    isSplitDeal
                                      ? "bg-[var(--accent)] text-white shadow-2xs"
                                      : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                                  }`}
                                >
                                  Yes (Split %)
                                </button>
                              </div>
                            </div>

                            {isSplitDeal && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-emerald-100">
                                <div className="space-y-1.5">
                                  <label className="font-semibold text-[var(--text-secondary)] block">
                                    1st Rep (Primary Owner)
                                  </label>
                                  <select
                                    value={primaryRepId}
                                    onChange={(e) => setPrimaryRepId(e.target.value)}
                                    disabled={!canEdit}
                                    className="w-full px-2.5 py-1.5 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium"
                                  >
                                    <option value="">Select Primary Rep...</option>
                                    {teamMembers.map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.fullName}
                                      </option>
                                    ))}
                                  </select>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] text-[var(--text-muted)]">Share %:</span>
                                    <input
                                      type="number"
                                      min="1"
                                      max="99"
                                      step="1"
                                      value={primarySplitPct}
                                      disabled={!canEdit}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setPrimarySplitPct(val);
                                        const num = parseFloat(val);
                                        if (!isNaN(num) && num >= 0 && num <= 100) {
                                          setPartnerSplitPct(String(Math.round((100 - num) * 100) / 100));
                                        }
                                      }}
                                      className="w-20 px-2 py-1 border border-gray-300 rounded-md font-mono font-bold text-emerald-700"
                                    />
                                    <span className="text-[11px] font-semibold text-emerald-700">
                                      ₹{(
                                        ((parseFloat(item.finalAmount || item.originalAmount || item.quotedPrice || "0") || 0) *
                                          (parseFloat(primarySplitPct) || 0)) /
                                        100
                                      ).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <label className="font-semibold text-[var(--text-secondary)] block">
                                    2nd Rep (Split Partner) <span className="text-rose-500">*</span>
                                  </label>
                                  <select
                                    value={partnerRepId}
                                    onChange={(e) => setPartnerRepId(e.target.value)}
                                    disabled={!canEdit}
                                    className="w-full px-2.5 py-1.5 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-[var(--accent)] font-medium"
                                  >
                                    <option value="">Select Split Partner...</option>
                                    {teamMembers
                                      .filter((m) => m.id !== primaryRepId)
                                      .map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {m.fullName}
                                        </option>
                                      ))}
                                  </select>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] text-[var(--text-muted)]">Share %:</span>
                                    <input
                                      type="number"
                                      min="1"
                                      max="99"
                                      step="1"
                                      value={partnerSplitPct}
                                      disabled={!canEdit}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setPartnerSplitPct(val);
                                        const num = parseFloat(val);
                                        if (!isNaN(num) && num >= 0 && num <= 100) {
                                          setPrimarySplitPct(String(Math.round((100 - num) * 100) / 100));
                                        }
                                      }}
                                      className="w-20 px-2 py-1 border border-gray-300 rounded-md font-mono font-bold text-indigo-700"
                                    />
                                    <span className="text-[11px] font-semibold text-indigo-700">
                                      ₹{(
                                        ((parseFloat(item.finalAmount || item.originalAmount || item.quotedPrice || "0") || 0) *
                                          (parseFloat(partnerSplitPct) || 0)) /
                                        100
                                      ).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 6. STAGE: CLOSED LOST (With Guidelines Answer) */}
                    {item.stage === "closed_lost" && (
                      <div className="bg-rose-50/80 border border-rose-200 rounded-xl p-4 space-y-3.5 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between border-b border-rose-200 pb-2">
                          <div className="flex items-center gap-1.5 font-bold text-rose-950 text-xs">
                            <AlertOctagon className="w-4 h-4 text-rose-600" />
                            <span>Closed Lost Record & Post-Mortem</span>
                          </div>
                          <span className="text-[10px] text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full font-medium">
                            Lost Analysis
                          </span>
                        </div>

                        {/* Guide answering: When will it be closed lost? */}
                        <div className="bg-white/90 border border-rose-200 rounded-lg p-3 text-[11px] text-rose-900 space-y-1.5">
                          <p className="font-bold text-rose-950 flex items-center gap-1">
                            <span>💡</span> When should a deal be marked as Closed Lost?
                          </p>
                          <ul className="list-disc list-inside space-y-1 text-rose-800">
                            <li>
                              <strong>Client Chose a Competitor:</strong> Customer opted for another provider (e.g. pricing gap or existing contract).
                            </li>
                            <li>
                              <strong>Budget / Price Disconnect:</strong> Customer confirmed no funds are allocated or minimum package exceeds budget.
                            </li>
                            <li>
                              <strong>Unresponsive / Ghosted:</strong> 3+ attempts across Call, WhatsApp, & Email over 14+ days with zero reply.
                            </li>
                            <li>
                              <strong>Project Cancelled:</strong> Client dropped the marketing campaign or paused business operations.
                            </li>
                            <li>
                              <strong>Policy / Feature Incompatibility:</strong> Client requires disallowed content under Meta WhatsApp API policies.
                            </li>
                          </ul>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Primary Lost Reason <span className="text-rose-500">*</span>
                            </label>
                            <select
                              value={item.lostReason || "Chose Competitor"}
                              onChange={(e) => updateCommercial(idx, "lostReason", e.target.value)}
                              required
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-rose-500 font-medium disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            >
                              <option value="Chose Competitor">Chose Competitor</option>
                              <option value="Budget / Pricing Mismatch">Budget / Pricing Mismatch</option>
                              <option value="Unresponsive / Ghosted (3+ Follow-ups)">Unresponsive / Ghosted (3+ Follow-ups)</option>
                              <option value="Feature / Policy Incompatibility">Feature / Policy Incompatibility</option>
                              <option value="Project Cancelled / Dropped">Project Cancelled / Dropped</option>
                              <option value="In-House Solution Built">In-House Solution Built</option>
                              <option value="Other">Other Reason</option>
                            </select>
                          </div>

                          {item.lostReason === "Chose Competitor" && (
                            <div>
                              <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                                Competitor Name
                              </label>
                              <input
                                type="text"
                                value={item.competitorName || ""}
                                onChange={(e) => updateCommercial(idx, "competitorName", e.target.value)}
                                placeholder="e.g. Gupshup, Wati, Aisensy, Kaleyra"
                                className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-rose-500"
                              />
                            </div>
                          )}

                          <div>
                            <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                              Future Re-contact / Renewal Date (Optional)
                            </label>
                            <input
                              type="date"
                              value={item.recontactDate || ""}
                              onChange={(e) => updateCommercial(idx, "recontactDate", e.target.value)}
                              disabled={!canEdit}
                              className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-rose-500 disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                            />
                            <p className="text-[10px] text-[var(--text-muted)] mt-0.5">
                              Follow up when their competitor annual contract is up for renewal.
                            </p>
                          </div>
                        </div>

                        <div>
                          <label className="font-semibold text-[var(--text-secondary)] mb-1 block">
                            Lost Remarks & Customer Feedback
                          </label>
                          <textarea
                            value={item.lostRemarks || item.notes || ""}
                            onChange={(e) => {
                              updateCommercial(idx, "lostRemarks", e.target.value);
                              updateCommercial(idx, "notes", e.target.value);
                            }}
                            rows={2}
                            placeholder="Feedback shared by client, what pricing or feature they got elsewhere, or key takeaways..."
                            disabled={!canEdit}
                            className="w-full px-3 py-2 bg-[var(--bg-surface-1)] border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-rose-500 resize-none text-[var(--text-primary)] disabled:bg-[var(--bg-surface-2)] disabled:text-[var(--text-secondary)] disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Button to Add Additional Deal Commercial & Pipeline Stage */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
              {canEdit ? (
                <button
                  type="button"
                  onClick={() => handleAddCommercial()}
                  className="px-4 py-2.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-2 border-dashed border-emerald-300 hover:border-emerald-400 rounded-xl flex items-center justify-center gap-2 transition shadow-2xs group"
                >
                  <Plus className="w-4 h-4 text-emerald-700 group-hover:scale-110 transition" />
                  <span>+ Add Commercial & Pipeline Stage for Additional Service</span>
                </button>
              ) : <div />}

              {/* Commercials Summary Badge */}
              {commercials.length > 1 && (
                <div className="text-xs font-medium text-[var(--text-secondary)] bg-[var(--bg-surface-2)] px-3 py-2 rounded-xl border border-[var(--border-hairline)] flex items-center justify-between sm:justify-start gap-3">
                  <span>
                    Packages: <strong>{commercials.length}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Total Credits:{" "}
                    <strong>{totalCredits.toLocaleString("en-IN")}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Total Value:{" "}
                    <strong className="text-emerald-700 font-mono">
                      {formatCurrency(totalQuotedValue)}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-2)] sticky bottom-0 z-20">
          <div className="flex items-center gap-3">
            {isEdit && canDelete && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={deleting || saving}
                className="px-3.5 py-2 text-xs text-rose-600 hover:text-white hover:bg-rose-600 bg-rose-50 border border-rose-200 hover:border-rose-600 rounded-lg font-semibold transition flex items-center gap-1.5 shadow-2xs"
                title="Permanently remove deal from pipeline (Level 2 & Level 3)"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Deal</span>
              </button>
            )}

            <p className="text-[11px] text-[var(--text-muted)]">
              {leadId ? (
                <span className="text-emerald-700 font-medium">
                  Linked to existing lead ({leadId.slice(0, 8)}...)
                </span>
              ) : (
                <span>A new lead record will automatically be created.</span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-[var(--text-secondary)] border border-[var(--border-hairline)] rounded-lg hover:bg-[var(--bg-surface-1)] font-medium transition"
            >
              {isEdit && !canEdit ? "Close" : "Cancel"}
            </button>
            {(!isEdit || canEdit) && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || deleting}
                className="px-5 py-2 text-xs bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white rounded-lg font-semibold shadow-xs transition disabled:opacity-50 flex items-center gap-2"
              >
                {saving ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Saving Deal...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>
                      {isEdit
                        ? "Update Deal"
                        : commercials.length > 1
                        ? `Save & Create ${commercials.length} Deal Packages`
                        : "Save & Create Deal"}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Delete Confirmation Dialog */}
        {showDeleteConfirm && (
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
                    Are you sure you want to delete this deal for{" "}
                    <strong>{companyName || contactName || "this customer"}</strong>?
                    This will remove the deal and its metrics permanently from the pipeline.
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  disabled={deleting}
                  className="px-3 py-1.5 text-xs text-[var(--text-secondary)] border border-[var(--border-hairline)] rounded-lg hover:bg-[var(--bg-surface-2)] font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="px-4 py-1.5 text-xs bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold flex items-center gap-1.5 shadow-xs transition"
                >
                  {deleting ? (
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
      </div>
    </div>
  );
}
