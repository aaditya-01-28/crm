"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Phone,
  PhoneCall,
  Contact,
  CalendarClock,
  KanbanSquare,
  CreditCard,
  BarChart3,
  Users,
  User,
  Settings,
  Building2,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { normalizeRole } from "@/lib/rbac";
import { useQuery } from "@tanstack/react-query";
import { useSidebar } from "./SidebarContext";
import { useSession } from "./SessionProvider";
import { APP_VERSION } from "@/lib/version";
import { sanitizeExternalUrl } from "@/lib/url-safety";

const NAV_ITEMS = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    roles: ["super_admin", "sales_manager", "sales_rep", "accounts_ops"],
  },
  {
    href: "/dialer",
    label: "Dialer",
    icon: Phone,
    roles: ["super_admin", "sales_manager", "sales_rep"],
  },
  {
    href: "/calls",
    label: "Call logs",
    icon: PhoneCall,
    roles: ["super_admin", "sales_manager", "sales_rep"],
  },
  {
    href: "/leads",
    label: "Leads",
    icon: Contact,
    roles: ["super_admin", "sales_manager", "sales_rep"],
  },
  {
    href: "/agenda",
    label: "Agenda",
    icon: CalendarClock,
    roles: ["super_admin", "sales_manager", "sales_rep"],
  },
  {
    href: "/pipeline",
    label: "Pipeline",
    icon: KanbanSquare,
    roles: ["super_admin", "sales_manager", "sales_rep"],
  },
  {
    href: "/payments",
    label: "Payments",
    icon: CreditCard,
    roles: ["super_admin", "sales_manager", "sales_rep", "accounts_ops"],
  },
  {
    href: "/reports",
    label: "Reports",
    icon: BarChart3,
    roles: ["super_admin", "sales_manager"],
  },
  {
    href: "/team",
    label: "Team",
    icon: Users,
    roles: ["super_admin", "sales_manager"],
  },
  {
    href: "/settings",
    label: "Workspace",
    icon: Settings,
    roles: ["super_admin"],
  },
  {
    href: "/platform",
    label: "Platform admin",
    icon: Building2,
    roles: ["super_admin"],
    platformOwnerOnly: true,
  },
  {
    href: "/profile",
    label: "Profile",
    icon: User,
    roles: ["super_admin", "sales_manager", "sales_rep", "accounts_ops"],
  },
];

interface SidebarProps {
  role: string;
}

export default function Sidebar({ role }: SidebarProps) {
  const pathname = usePathname();
  const normalizedRole = normalizeRole(role);
  const { isCollapsed, toggleCollapse, isMobileOpen, closeMobile } = useSidebar();
  const { isPlatformOwner, tenant } = useSession();

  const brandName = tenant?.name || "Textora Engage";
  const brandLogo = sanitizeExternalUrl(tenant?.brandLogoUrl, { allowRelative: true });
  const brandTitleSize =
    brandName.length > 24
      ? "text-[13px]"
      : brandName.length > 16
        ? "text-[14px]"
        : "text-[15px]";

  const { data: reqData } = useQuery<{ pendingCount: number }>({
    queryKey: ["password-requests-count"],
    queryFn: async () => {
      const res = await fetch("/api/team/password-requests");
      if (!res.ok) return { pendingCount: 0 };
      return res.json();
    },
    enabled: normalizedRole === "super_admin",
    refetchInterval: () => (typeof document !== "undefined" && document.hidden ? false : 30000),
    refetchIntervalInBackground: false,
  });

  const visibleItems = NAV_ITEMS.filter(
    (item) =>
      item.roles.includes(normalizedRole) &&
      (!(item as { platformOwnerOnly?: boolean }).platformOwnerOnly || isPlatformOwner)
  );

  const renderNavLink = (
    item: (typeof NAV_ITEMS)[number],
    collapsed: boolean,
    onNavigate?: () => void
  ) => {
    const Icon = item.icon;
    const active = pathname.startsWith(item.href);
    const showTeamBadge = item.href === "/team" && (reqData?.pendingCount || 0) > 0;

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        title={collapsed ? item.label : undefined}
        className={cn(
          "relative flex items-center rounded-lg text-[13.5px] font-medium transition-colors duration-150 group",
          collapsed ? "justify-center h-9 w-full" : "gap-2.5 px-3 h-9",
          active
            ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
            : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
        )}
      >
        {active && !collapsed && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-[var(--accent)]"
          />
        )}
        <Icon
          strokeWidth={1.75}
          className={cn(
            "w-4 h-4 shrink-0 transition-colors",
            active
              ? "text-[var(--accent)]"
              : "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
          )}
        />
        {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
        {!collapsed && showTeamBadge && (
          <span className="px-1.5 py-0.5 rounded text-[11px] font-mono font-medium bg-amber-500/15 text-amber-700 dark:text-amber-400">
            {reqData?.pendingCount}
          </span>
        )}
        {collapsed && showTeamBadge && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-[var(--bg-surface-1)]" />
        )}
      </Link>
    );
  };

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 z-40 backdrop-blur-[2px] md:hidden"
          onClick={closeMobile}
          aria-hidden="true"
        />
      )}

      {/* Mobile Drawer */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-64 bg-[var(--bg-surface-1)] text-[var(--text-primary)] flex flex-col border-r border-[var(--border-hairline)] transition-transform duration-200 ease-out md:hidden",
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="px-4 py-3.5 border-b border-[var(--border-hairline)] flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/dashboard"
              onClick={closeMobile}
              className="flex items-center min-w-0"
            >
              <img
                src={brandLogo || "/icon.png"}
                alt={brandName}
                className="h-9 w-auto max-w-[175px] object-contain object-left"
              />
            </Link>

            <button
              onClick={closeMobile}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition shrink-0"
              aria-label="Close menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col">
            <span className={cn("font-semibold tracking-tight leading-snug break-words text-[var(--text-primary)]", brandTitleSize)}>
              {brandName}
            </span>
            <span className="text-xs font-medium text-[var(--text-muted)] leading-tight mt-0.5">
              Sales CRM
            </span>
          </div>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
          {visibleItems.map((item) => renderNavLink(item, false, closeMobile))}
        </nav>

        <div className="px-4 py-3 border-t border-[var(--border-hairline)] text-xs text-[var(--text-muted)] flex items-center justify-between">
          <span>Textora Engage</span>
          <span className="font-mono text-[11px]">v{APP_VERSION}</span>
        </div>
      </aside>

      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden md:flex flex-col shrink-0 bg-[var(--bg-surface-1)] text-[var(--text-primary)] border-r border-[var(--border-hairline)] select-none transition-[width] duration-200 ease-out",
          isCollapsed ? "w-16" : "w-60"
        )}
      >
        <div
          className={cn(
            "border-b border-[var(--border-hairline)]",
            isCollapsed ? "py-3 px-2 flex flex-col items-center justify-center gap-2" : "px-4 py-3.5 flex flex-col gap-2"
          )}
        >
          {isCollapsed ? (
            <>
              <Link
                href="/dashboard"
                className="w-10 h-10 rounded-lg bg-[var(--bg-surface-2)] border border-[var(--border-hairline)] flex items-center justify-center hover:border-[var(--accent)] transition-colors"
                title={`${brandName} — Dashboard`}
              >
                <img
                  src={brandLogo || "/icon.png"}
                  alt={brandName}
                  className="w-7 h-7 object-contain rounded"
                />
              </Link>
              <button
                onClick={toggleCollapse}
                className="p-1.5 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition cursor-pointer"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <Link
                  href="/dashboard"
                  className="flex items-center min-w-0 hover:opacity-85 transition"
                  title={brandName}
                >
                  <img
                    src={brandLogo || "/icon.png"}
                    alt={brandName}
                    className="h-9 w-auto max-w-[165px] object-contain object-left"
                  />
                </Link>

                <button
                  onClick={toggleCollapse}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition cursor-pointer shrink-0"
                  title="Collapse sidebar"
                  aria-label="Collapse sidebar"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col">
                <span className={cn("font-semibold tracking-tight leading-snug break-words text-[var(--text-primary)]", brandTitleSize)}>
                  {brandName}
                </span>
                <span className="text-xs font-medium text-[var(--text-muted)] leading-tight mt-0.5">
                  Sales CRM
                </span>
              </div>
            </>
          )}
        </div>

        <nav className={cn("flex-1 py-3 space-y-0.5 overflow-y-auto", isCollapsed ? "px-2" : "px-3")}>
          {visibleItems.map((item) => renderNavLink(item, isCollapsed))}
        </nav>

        <div
          className={cn(
            "border-t border-[var(--border-hairline)] text-[var(--text-muted)]",
            isCollapsed
              ? "py-3 px-2 flex flex-col items-center gap-1"
              : "px-4 py-3 flex items-center justify-between text-xs"
          )}
        >
          {isCollapsed ? (
            <span className="font-mono text-[10px]" title={`v${APP_VERSION}`}>
              v{APP_VERSION}
            </span>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                <span className="text-xs text-[var(--text-secondary)]">Connected</span>
              </div>
              <span className="font-mono text-[11px]">v{APP_VERSION}</span>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
