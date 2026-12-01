"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Menu, Clock, Sun, Moon } from "lucide-react";
import { toast } from "sonner";
import type { JWTPayload } from "@/lib/auth";
import { useSidebar } from "./SidebarContext";
import { NotificationBell } from "./NotificationBell";
import { sanitizeExternalUrl } from "@/lib/url-safety";
import { useTheme } from "@/components/theme/ThemeProvider";

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super admin",
  sales_manager: "Sales manager",
  sales_rep: "Sales rep",
  accounts_ops: "Accounts & ops",
};

function formatLastLogin(dateStr?: string | null): { display: string; full: string } {
  if (!dateStr) {
    return { display: "First session", full: "First recorded session for this account" };
  }
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) {
      return { display: "First session", full: "First recorded session for this account" };
    }
    const datePart = d.toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
    });
    const timePart = d.toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    const full = d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });
    return {
      display: `${datePart}, ${timePart}`,
      full,
    };
  } catch {
    return { display: "Active session", full: "Current session active (9-hr window)" };
  }
}

export default function TopBar({ user }: { user: JWTPayload }) {
  const router = useRouter();
  const { toggleMobile } = useSidebar();
  const { theme, toggleTheme } = useTheme();
  const lastLoginInfo = formatLastLogin(user.lastLoginAt);

  // Enforce strict 9-hour automatic webapp logout from loginAt
  useEffect(() => {
    if (!user.loginAt) return;
    const loginMs = new Date(user.loginAt).getTime();
    if (isNaN(loginMs)) return;

    const NINE_HOURS_MS = 9 * 60 * 60 * 1000;
    const expireAt = loginMs + NINE_HOURS_MS;

    const forceLogout = async () => {
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } catch {}
      window.location.href = "/login?expired=1";
    };

    const remaining = expireAt - Date.now();
    if (remaining <= 0) {
      forceLogout();
      return;
    }

    const timer = setTimeout(forceLogout, remaining);
    return () => clearTimeout(timer);
  }, [user.loginAt]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    toast.success("Logged out");
    router.push("/login");
    router.refresh();
  }

  const safeAvatar = sanitizeExternalUrl(user.avatarUrl, { allowRelative: true });

  return (
    <header className="h-14 bg-[var(--bg-surface-1)] border-b border-[var(--border-hairline)] px-4 sm:px-6 flex items-center justify-between shrink-0">
      {/* Left: Mobile trigger + clean workspace identity */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={toggleMobile}
          className="md:hidden p-1.5 -ml-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] rounded-lg transition"
          aria-label="Open sidebar navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-sm tracking-tight text-[var(--text-primary)] truncate">
            Textora Engage
          </span>
          <span className="hidden sm:inline-block text-xs text-[var(--text-muted)]">
            /
          </span>
          <span className="hidden sm:inline-block text-xs text-[var(--text-muted)] truncate">
            Cloud telephony &amp; sales CRM
          </span>
        </div>
      </div>

      {/* Right: Last login, theme toggle, notifications, profile, logout */}
      <div className="flex items-center gap-1.5 sm:gap-2.5">
        <div
          className="hidden lg:flex items-center gap-2 px-2.5 py-1 bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] rounded-lg"
          title={`Last login: ${lastLoginInfo.full} • 9-hr session`}
        >
          <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          <span className="text-xs text-[var(--text-secondary)] font-mono tabular-nums">
            {lastLoginInfo.display}
          </span>
        </div>

        <button
          onClick={toggleTheme}
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-1)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition cursor-pointer"
          title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
          aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
        >
          {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>

        <NotificationBell />

        <Link
          href="/profile"
          className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-[var(--bg-surface-hover)] transition group"
          title="Manage profile"
        >
          <div className="w-7 h-7 rounded-md bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center font-semibold text-xs overflow-hidden shrink-0">
            {safeAvatar ? (
              <img src={safeAvatar} alt={user.fullName} className="w-full h-full object-cover" />
            ) : (
              user.fullName.charAt(0).toUpperCase()
            )}
          </div>
          <div className="text-left hidden sm:block leading-tight">
            <p className="text-xs font-medium text-[var(--text-primary)]">
              {user.fullName}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              {ROLE_LABELS[user.role] || user.role}
            </p>
          </div>
        </Link>

        <button
          onClick={handleLogout}
          className="h-8 inline-flex items-center gap-1.5 text-[var(--text-muted)] hover:text-red-600 dark:hover:text-red-400 transition text-xs font-medium px-2 rounded-lg hover:bg-red-500/10 cursor-pointer"
          title="Log out"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Log out</span>
        </button>
      </div>
    </header>
  );
}
