import { NextRequest, NextResponse } from "next/server";
import { queryUserByEmail, withClient } from "@/lib/db";
import bcrypt from "bcryptjs";
import {
  signAccessToken,
  signRefreshToken,
  setAuthCookies,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { isPlatformOwnerEmail, isSubscriptionActive } from "@/lib/plans";
import { getTenantCatalog } from "@/lib/catalog";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password, client } = body;
    const isMobileClient = client === "mobile";

    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const ip = getClientIp(request);
    const rate = checkRateLimit(`login:${ip}:${cleanEmail}`, 15, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Please wait a few minutes and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const user = await queryUserByEmail(cleanEmail);

    if (!user) {
      return NextResponse.json(
        { error: "Invalid credentials" },
        { status: 401 }
      );
    }

    const subCheck = isSubscriptionActive({
      orgIsActive: user.orgIsActive,
      subscriptionStatus: user.subscriptionStatus,
      subscriptionExpiresAt: user.subscriptionExpiresAt,
    });
    if (!subCheck.active) {
      return NextResponse.json(
        { error: subCheck.reason || "This organization workspace has been suspended. Please contact support." },
        { status: 403 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "This user account has been blocked or suspended by an Administrator. Please contact Super Admin." },
        { status: 403 }
      );
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid credentials" },
        { status: 401 }
      );
    }

    const mustChangePassword = Boolean(user.mustChangePassword);

    const now = new Date();
    const loginTimestamp = now.toISOString();
    // The last login before this session was initiated
    const previousLoginTimestamp = user.lastLoginAt || null;

    // Record login in database and fetch workspace catalog in one client trip
    let catalogItems: unknown[] = [];
    await withClient(async (client) => {
      await client.query(
        "UPDATE users SET previous_login_at = last_login_at, last_login_at = $1 WHERE id = $2",
        [now, user.id]
      );
      const cat = await getTenantCatalog(client, user.tenantId, { planTier: user.planTier });
      catalogItems = cat.items;
    }).catch((err) => console.warn("[LOGIN] failed to update last_login_at:", err));

    const jwtPayload = {
      sub: user.id,
      tenantId: user.tenantId,
      role: user.role,
      email: user.email,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl && user.avatarUrl.length < 500 ? user.avatarUrl : null,
      mustChangePassword,
      tokenVersion: user.tokenVersion,
      lastLoginAt: previousLoginTimestamp,
      loginAt: loginTimestamp,
      phoneNumber: user.phoneNumber || null,
    };

    const accessToken = await signAccessToken(
      jwtPayload,
      isMobileClient ? "12h" : undefined
    );
    const refreshToken = await signRefreshToken(jwtPayload);

    const response = NextResponse.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        tenantName: user.tenant.name,
        tenant: { ...user.tenant, catalog: catalogItems },
        isPlatformOwner: isPlatformOwnerEmail(user.email),
        avatarUrl: user.avatarUrl ?? null,
        mustChangePassword,
        lastLoginAt: previousLoginTimestamp,
        phoneNumber: user.phoneNumber || null,
      },
      mustChangePassword,
      accessToken,
      refreshToken,
    });

    setAuthCookies(response, accessToken, refreshToken);
    return response;
  } catch (error) {
    console.error("[LOGIN]", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
