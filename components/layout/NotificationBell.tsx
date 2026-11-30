"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Calendar, Phone, Video, CheckCircle2, Clock, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime } from "@/lib/utils";
import { useSession } from "@/components/layout/SessionProvider";
import { isManagerOrAdmin } from "@/lib/rbac";
import { sanitizeExternalUrl } from "@/lib/url-safety";

interface TaskItem {
  id: string;
  leadId: string;
  taskType: string;
  scheduledTime: string | null;
  status: string;
  meetingLink: string | null;
  notes: string | null;
  lead?: {
    id?: string;
    phoneNumber?: string;
    contactName?: string | null;
    companyName?: string | null;
  };
  rep?: { fullName: string };
}

export function NotificationBell() {
  const { role } = useSession();
  const canCallFromNotification = !isManagerOrAdmin(role);
  const [isOpen, setIsOpen] = useState(false);
  const [tasks, setTasks] = useState<{ overdue: TaskItem[]; today: TaskItem[] }>({ overdue: [], today: [] });
  const [readTaskIds, setReadTaskIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Load read notification IDs from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem("read_agenda_notifications");
      if (stored) {
        setReadTaskIds(new Set(JSON.parse(stored)));
      }
    } catch (_) {}
  }, []);

  async function fetchTasks() {
    try {
      const res = await fetch("/api/tasks");
      if (!res.ok) return;
      const data = await res.json();
      setTasks({
        overdue: data.overdue || [],
        today: data.today || [],
      });
    } catch {
      // silently handle
    }
  }

  function markAsRead(taskId: string) {
    const next = new Set(readTaskIds);
    next.add(taskId);
    setReadTaskIds(next);
    try {
      localStorage.setItem("read_agenda_notifications", JSON.stringify(Array.from(next)));
    } catch (_) {}
    toast.success("Notification marked as read");
  }

  function markAllAsRead() {
    const next = new Set(readTaskIds);
    const all = [...tasks.overdue, ...tasks.today];
    all.forEach((t) => next.add(t.id));
    setReadTaskIds(next);
    try {
      localStorage.setItem("read_agenda_notifications", JSON.stringify(Array.from(next)));
    } catch (_) {}
    toast.success("All notifications marked as read");
  }

  useEffect(() => {
    fetchTasks();
    const interval = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        fetchTasks();
      }
    }, 45_000);
    const onVisChange = () => {
      if (!document.hidden) {
        fetchTasks();
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisChange);
    };
  }, []);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  async function triggerPushToDial(phoneNumber?: string, leadId?: string, contactName?: string, companyName?: string) {
    if (!phoneNumber) return;
    try {
      const res = await fetch("/api/telephony/push-to-dial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId, phoneNumber, contactName, companyName }),
      });
      if (res.ok) {
        toast.success(`📲 Dialing ${phoneNumber} on Textora Dialer!`);
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Failed to trigger dialer");
      }
    } catch {
      toast.error("Network error triggering call");
    }
  }

  const allActiveTasks = [...tasks.overdue, ...tasks.today];
  const unreadTasks = allActiveTasks.filter(
    (t) => t.status === "pending" && !readTaskIds.has(t.id)
  );
  const pendingCount = unreadTasks.length;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) fetchTasks();
        }}
        className="relative p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] rounded-xl transition cursor-pointer"
        aria-label="Agenda Reminders & Notifications"
        title="Agenda Notifications & Upcoming Reminders"
      >
        <Bell className="w-4 h-4" />
        {pendingCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-red-600 text-[10px] font-mono font-semibold text-white">
            {pendingCount > 9 ? "9+" : pendingCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-[var(--bg-surface-1)] rounded-xl shadow-lg border border-[var(--border-hairline)] z-50 overflow-hidden">
          <div className="px-4 py-3 bg-[var(--bg-surface-2)] border-b border-[var(--border-hairline)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--accent)]" />
              <span className="font-semibold text-[var(--text-primary)] text-sm">Agenda &amp; reminders</span>
              {pendingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded text-[11px] font-mono font-medium bg-[var(--accent-soft)] text-[var(--accent)]">
                  {pendingCount} due
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              {pendingCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Read all
                </button>
              )}
              <Link
                href="/agenda"
                onClick={() => setIsOpen(false)}
                className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1"
              >
                Full agenda
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-hairline)]">
            {unreadTasks.length === 0 ? (
              <div className="p-6 text-center text-[var(--text-muted)] text-xs">
                <CheckCircle2 className="w-7 h-7 mx-auto text-[var(--accent)] mb-2 opacity-80" />
                <p className="font-medium text-[var(--text-primary)]">All caught up</p>
                <p className="mt-0.5">No unread agenda reminders right now.</p>
              </div>
            ) : (
              unreadTasks.map((task) => {
                const targetName =
                  task.lead?.companyName || task.lead?.contactName || task.lead?.phoneNumber || "Scheduled Contact";
                const isOverdue = tasks.overdue.some((o) => o.id === task.id);
                const taskTypeLabel = task.taskType === "product_demo" ? "Demo" : "Callback";

                return (
                  <div key={task.id} className="p-3 hover:bg-[var(--bg-surface-hover)] transition flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[11px] font-medium px-1.5 py-0.5 rounded border ${
                              isOverdue
                                ? "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20"
                                : "bg-[var(--accent-soft)] text-[var(--accent)] border-emerald-500/20"
                            }`}
                          >
                            {isOverdue ? "Overdue" : taskTypeLabel}
                          </span>
                          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">{targetName}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] mt-1 flex-wrap">
                          <span className="flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="w-3 h-3 shrink-0" />
                            {task.scheduledTime ? formatDateTime(task.scheduledTime) : "No time set"}
                          </span>
                          {task.rep?.fullName && (
                            <span className="text-[11px] text-[var(--text-secondary)] bg-[var(--bg-surface-2)] px-1.5 py-0.5 rounded border border-[var(--border-hairline)]">
                              {task.rep.fullName}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => markAsRead(task.id)}
                        className="text-[var(--text-muted)] hover:text-[var(--accent)] p-1 rounded-md transition cursor-pointer"
                        title="Mark as read"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    </div>

                    {(canCallFromNotification && task.lead?.phoneNumber) || task.meetingLink ? (
                      <div className="flex items-center gap-2 mt-1">
                        {canCallFromNotification && task.lead?.phoneNumber && (
                          <button
                            onClick={() =>
                              triggerPushToDial(
                                task.lead?.phoneNumber,
                                task.leadId,
                                task.lead?.contactName || undefined,
                                task.lead?.companyName || undefined
                              )
                            }
                            className="flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] rounded-md transition cursor-pointer"
                          >
                            <Phone className="w-3 h-3" />
                            Call now
                          </button>
                        )}
                        {task.meetingLink && (() => {
                          const safeMeetingLink = sanitizeExternalUrl(task.meetingLink);
                          return safeMeetingLink ? (
                            <a
                              href={safeMeetingLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 bg-[var(--bg-surface-2)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] rounded-md transition"
                            >
                              <Video className="w-3 h-3" />
                              Join meeting
                            </a>
                          ) : null;
                        })()}
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>

          <div className="px-3 py-2 bg-[var(--bg-surface-2)] border-t border-[var(--border-hairline)] text-center">
            <p className="text-[11px] text-[var(--text-muted)]">
              Alerts fire 5 min before &amp; at scheduled time
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
