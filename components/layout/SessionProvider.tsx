"use client";

import { createContext, useContext, useEffect } from "react";
import { isManagerOrAdmin, isAdmin, normalizeRole } from "@/lib/rbac";

export interface TenantBrandingInfo {
  name: string;
  planTier?: string;
  subscriptionStatus?: string;
  maxUsers?: number;
  subscriptionExpiresAt?: string | null;
  brandLogoUrl?: string | null;
  brandPrimaryColor?: string | null;
  whatsappPitchTemplate?: string | null;
  supportEmail?: string | null;
}

interface SessionContextValue {
  role: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  userPhone?: string;
  isPlatformOwner?: boolean;
  tenant?: TenantBrandingInfo;
}

const SessionContext = createContext<SessionContextValue>({
  role: "sales_rep",
  userId: "",
  userName: "User",
  userEmail: "",
  userPhone: "",
  isPlatformOwner: false,
  tenant: { name: "Textora Engage" },
});

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function shadeHex(r: number, g: number, b: number, factor: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r * factor), clamp(g * factor), clamp(b * factor)]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;
}

function mixHex(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number, weight: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(r1 * weight + r2 * (1 - weight));
  const g = clamp(g1 * weight + g2 * (1 - weight));
  const b = clamp(b1 * weight + b2 * (1 - weight));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function SessionProvider({
  role,
  userId,
  userName,
  userEmail,
  userPhone,
  isPlatformOwner,
  tenant,
  children,
}: {
  role: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  userPhone?: string;
  isPlatformOwner?: boolean;
  tenant?: TenantBrandingInfo;
  children: React.ReactNode;
}) {
  const rawColor = tenant?.brandPrimaryColor?.trim() || "";

  useEffect(() => {
    const root = document.documentElement;
    const rgb = parseHexRgb(rawColor);
    if (!rgb) {
      root.style.removeProperty("--accent");
      root.style.removeProperty("--accent-hover");
      root.style.removeProperty("--accent-soft");
      root.style.removeProperty("--accent-fg");
      root.style.removeProperty("--sidebar-bg");
      root.style.removeProperty("--sidebar-active-bg");
      return;
    }

    const [r, g, b] = rgb;
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    root.style.setProperty("--accent", `#${rawColor.replace("#", "")}`);
    root.style.setProperty("--accent-hover", shadeHex(r, g, b, 0.86));
    root.style.setProperty("--accent-soft", `rgba(${r}, ${g}, ${b}, 0.11)`);
    root.style.setProperty("--accent-fg", luminance > 0.62 ? "#0f172a" : "#ffffff");
    // Deep Brand-Tinted sidebar surface: mixes 24% of accent color into deep slate #0b1120
    root.style.setProperty("--sidebar-bg", mixHex(r, g, b, 11, 17, 32, 0.24));
    root.style.setProperty("--sidebar-active-bg", `rgba(${r}, ${g}, ${b}, 0.24)`);
  }, [rawColor]);

  return (
    <SessionContext.Provider
      value={{
        role: normalizeRole(role),
        userId,
        userName: userName || "User",
        userEmail: userEmail || "",
        userPhone: userPhone || "",
        isPlatformOwner: Boolean(isPlatformOwner),
        tenant: tenant || { name: "Textora Engage" },
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

/** Use this hook inside any client component to get the current user's role */
export function useSession(): SessionContextValue {
  return useContext(SessionContext);
}

/** Returns true if the current user is Level 3 Admin */
export function useIsAdmin(): boolean {
  const { role } = useSession();
  return isAdmin(role);
}

/** Returns true if the current user is Level 2 Manager or Level 3 Admin */
export function useIsManagerOrAdmin(): boolean {
  const { role } = useSession();
  return isManagerOrAdmin(role);
}

/** Returns true if the current user can import/create leads (Level 2 or 3 only) */
export function useCanImportLeads(): boolean {
  const { role } = useSession();
  return isManagerOrAdmin(role);
}

/** Returns true if the current user can assign leads to reps (Level 2 or 3 only) */
export function useCanAssignLeads(): boolean {
  const { role } = useSession();
  return isManagerOrAdmin(role);
}
