import { requireActiveSession } from "@/lib/auth";
import { query, queryUserById } from "@/lib/db";
import { isPlatformOwnerEmail } from "@/lib/plans";
import { redirect } from "next/navigation";
import Sidebar from "@/components/layout/Sidebar";
import TopBar from "@/components/layout/TopBar";
import { SessionProvider } from "@/components/layout/SessionProvider";
import { SidebarProvider } from "@/components/layout/SidebarContext";
import { AgendaNotificationListener } from "@/components/agenda/AgendaNotificationListener";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireActiveSession();
  if (!session) {
    redirect("/login");
  }

  if (session.mustChangePassword) {
    redirect("/login?mustChangePassword=true");
  }

  let enrichedUser = session;
  let userPhone: string | null = session.phoneNumber || null;
  let userEmail: string | null = session.email || null;
  let tenantInfo = {
    name: "Textora Engage",
    planTier: "internal",
    subscriptionStatus: "active",
    maxUsers: 25,
    subscriptionExpiresAt: null as string | null,
    brandLogoUrl: null as string | null,
    brandPrimaryColor: null as string | null,
    whatsappPitchTemplate: null as string | null,
    supportEmail: null as string | null,
  };

  try {
    const [userRes, fullUser] = await Promise.all([
      query<{ lastLoginAt: Date | null; phoneNumber: string | null; email: string | null }>(
        `SELECT last_login_at as "lastLoginAt", phone_number as "phoneNumber", email FROM users WHERE id = $1 AND tenant_id = $2`,
        [session.sub, session.tenantId]
      ),
      queryUserById(session.sub),
    ]);
    if (userRes[0]) {
      if (userRes[0].lastLoginAt && !session.lastLoginAt && !session.loginAt) {
        enrichedUser = {
          ...session,
          lastLoginAt: new Date(userRes[0].lastLoginAt).toISOString(),
        };
      }
      if (userRes[0].phoneNumber) {
        userPhone = userRes[0].phoneNumber;
      }
      if (userRes[0].email) {
        userEmail = userRes[0].email;
      }
    }
    if (fullUser?.tenant) {
      tenantInfo = fullUser.tenant;
    }
  } catch {}

  const isPlatformOwner = isPlatformOwnerEmail(userEmail || session.email);

  return (
    <SessionProvider
      role={session.role}
      userId={session.sub}
      userName={session.fullName}
      userEmail={userEmail || session.email}
      userPhone={userPhone || session.phoneNumber || undefined}
      isPlatformOwner={isPlatformOwner}
      tenant={tenantInfo}
    >
      <SidebarProvider>
        <div className="flex h-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
          <Sidebar role={session.role} />
          <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
            <TopBar user={enrichedUser} />
            <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6">
              <div className="mx-auto w-full max-w-[1600px]">{children}</div>
            </main>
          </div>
        </div>
        <AgendaNotificationListener />
      </SidebarProvider>
    </SessionProvider>
  );
}
