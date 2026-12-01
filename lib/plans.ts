export type PlanTier = "internal" | "trial" | "starter" | "growth" | "enterprise";
export type SubscriptionStatus = "active" | "trialing" | "past_due" | "suspended" | "expired";

export interface PlanDefinition {
  tier: PlanTier;
  label: string;
  defaultMaxUsers: number;
  defaultMaxLeads: number;
  defaultMaxCatalogItems: number;
  defaultTrialDays: number | null;
}

export const PLAN_CATALOG: Record<PlanTier, PlanDefinition> = {
  internal: {
    tier: "internal",
    label: "Internal (Unlimited)",
    defaultMaxUsers: 250,
    defaultMaxLeads: 1000000,
    defaultMaxCatalogItems: 1000,
    defaultTrialDays: null,
  },
  trial: {
    tier: "trial",
    label: "14-Day Free Trial",
    defaultMaxUsers: 5,
    defaultMaxLeads: 2500,
    defaultMaxCatalogItems: 10,
    defaultTrialDays: 14,
  },
  starter: {
    tier: "starter",
    label: "Starter",
    defaultMaxUsers: 10,
    defaultMaxLeads: 25000,
    defaultMaxCatalogItems: 25,
    defaultTrialDays: null,
  },
  growth: {
    tier: "growth",
    label: "Growth",
    defaultMaxUsers: 30,
    defaultMaxLeads: 150000,
    defaultMaxCatalogItems: 100,
    defaultTrialDays: null,
  },
  enterprise: {
    tier: "enterprise",
    label: "Enterprise",
    defaultMaxUsers: 150,
    defaultMaxLeads: 1000000,
    defaultMaxCatalogItems: 500,
    defaultTrialDays: null,
  },
};

export const ALLOWED_PLAN_TIERS = new Set<string>(Object.keys(PLAN_CATALOG));
export const ALLOWED_SUBSCRIPTION_STATUSES = new Set<string>([
  "active",
  "trialing",
  "past_due",
  "suspended",
  "expired",
]);

export function normalizePlanTier(tier?: string | null): PlanTier {
  const clean = (tier || "").toLowerCase().trim();
  if (clean in PLAN_CATALOG) {
    return clean as PlanTier;
  }
  return "starter";
}

export function isSubscriptionActive(org: {
  orgIsActive?: boolean | null;
  subscriptionStatus?: string | null;
  subscriptionExpiresAt?: string | Date | null;
}): { active: boolean; reason?: string } {
  if (org.orgIsActive === false) {
    return { active: false, reason: "This organization workspace has been suspended." };
  }
  const status = (org.subscriptionStatus || "active").toLowerCase().trim();
  if (status === "suspended" || status === "expired") {
    return {
      active: false,
      reason: `Workspace subscription is ${status}. Please contact your administrator.`,
    };
  }
  if (org.subscriptionExpiresAt) {
    const expiresMs = new Date(org.subscriptionExpiresAt).getTime();
    if (!Number.isNaN(expiresMs) && expiresMs < Date.now()) {
      return {
        active: false,
        reason: "Workspace subscription has expired. Please renew your plan to continue.",
      };
    }
  }
  return { active: true };
}

export function isPlatformOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  const raw = process.env.PLATFORM_OWNER_EMAILS || "";
  if (!raw.trim()) return false;
  const target = email.trim().toLowerCase();
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(target);
}
