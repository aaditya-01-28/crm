import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { signAccessToken } from "../lib/auth";
import { isPlatformOwnerEmail, isSubscriptionActive } from "../lib/plans";
import { GET as platformTenantsGet, POST as platformTenantsPost } from "../app/api/platform/tenants/route";
import { PATCH as platformTenantPatch, DELETE as platformTenantDelete } from "../app/api/platform/tenants/[id]/route";
import { POST as teamPost } from "../app/api/team/route";
import { PATCH as brandingPatch } from "../app/api/settings/branding/route";
import { GET as catalogGet, POST as catalogPost } from "../app/api/settings/catalog/route";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const OWNER_ID = "aaaa1111-1111-4111-8111-111111111111";
const ADMIN_ID = "bbbb1111-1111-4111-8111-111111111111";
const REP_ID = "cccc1111-1111-4111-8111-111111111111";

type QueryHandler = (sql: string, params: unknown[]) => { rows: any[]; rowCount?: number };
let customHandler: QueryHandler | null = null;
let recordedQueries: Array<{ sql: string; params: unknown[] }> = [];

function baseUser(id: string) {
  if (id === OWNER_ID) {
    return {
      id: OWNER_ID,
      tenantId: TENANT_A,
      role: "super_admin",
      email: "owner@textorasms.com",
      fullName: "Platform Owner",
      isActive: true,
      orgIsActive: true,
      subscriptionStatus: "active",
      subscriptionExpiresAt: null,
      tokenVersion: 1,
      mustChangePassword: false,
    };
  }
  if (id === ADMIN_ID) {
    return {
      id: ADMIN_ID,
      tenantId: TENANT_B,
      role: "super_admin",
      email: "admin@clientb.example",
      fullName: "Client Admin",
      isActive: true,
      orgIsActive: true,
      subscriptionStatus: "active",
      subscriptionExpiresAt: null,
      tokenVersion: 1,
      mustChangePassword: false,
    };
  }
  return {
    id: REP_ID,
    tenantId: TENANT_B,
    role: "sales_rep",
    email: "rep@clientb.example",
    fullName: "Client Rep",
    isActive: true,
    orgIsActive: true,
    subscriptionStatus: "active",
    subscriptionExpiresAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
  };
}

function installFakePool() {
  globalThis._dbSchemaInitialized = true;
  globalThis._pgPool = {
    connect: async () => ({
      query: async (sql: string, params: unknown[] = []) => {
        const trimmed = sql.trim();
        recordedQueries.push({ sql: trimmed, params });
        if (trimmed === "BEGIN" || trimmed === "COMMIT" || trimmed === "ROLLBACK") {
          return { rows: [], rowCount: 0 };
        }
        if (trimmed.includes("FROM users u") && trimmed.includes("JOIN organizations o") && trimmed.includes("WHERE u.id = $1")) {
          const u = baseUser(String(params[0] ?? ""));
          return { rows: [u], rowCount: 1 };
        }
        if (customHandler) return customHandler(trimmed, params);
        return { rows: [], rowCount: 0 };
      },
      release: () => {},
    }),
  } as any;
}

async function makeToken(id: string) {
  const u = baseUser(id);
  return signAccessToken({
    sub: u.id,
    tenantId: u.tenantId,
    role: u.role,
    email: u.email,
    fullName: u.fullName,
    tokenVersion: 1,
  });
}

function makeReq(url: string, method: string, body?: unknown, token?: string) {
  return new NextRequest(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Phase 2 Commercial Multi-Tenancy, Plans & Branding", () => {
  beforeEach(() => {
    recordedQueries = [];
    customHandler = null;
    process.env.PLATFORM_OWNER_EMAILS = "owner@textorasms.com";
    installFakePool();
  });

  it("evaluates platform owner emails and subscription expiry/status accurately", () => {
    assert.equal(isPlatformOwnerEmail("owner@textorasms.com"), true);
    assert.equal(isPlatformOwnerEmail("OWNER@textorasms.com"), true);
    assert.equal(isPlatformOwnerEmail("admin@clientb.example"), false);

    assert.equal(isSubscriptionActive({ orgIsActive: true, subscriptionStatus: "active" }).active, true);
    assert.equal(isSubscriptionActive({ orgIsActive: false }).active, false);
    assert.equal(isSubscriptionActive({ orgIsActive: true, subscriptionStatus: "suspended" }).active, false);
    assert.equal(
      isSubscriptionActive({
        orgIsActive: true,
        subscriptionStatus: "trialing",
        subscriptionExpiresAt: new Date(Date.now() - 60_000),
      }).active,
      false
    );
  });

  it("restricts /api/platform/tenants to platform owners and provisions workspaces cleanly", async () => {
    const clientAdminToken = await makeToken(ADMIN_ID);
    const forbidden = await platformTenantsGet(
      makeReq("http://localhost/api/platform/tenants", "GET", undefined, clientAdminToken)
    );
    assert.equal(forbidden.status, 403);

    const ownerToken = await makeToken(OWNER_ID);
    customHandler = (sql) => {
      if (sql.includes("INSERT INTO organizations")) {
        return { rows: [{ id: TENANT_B, name: "Acme Corp", planTier: "starter", maxUsers: 10 }], rowCount: 1 };
      }
      if (sql.includes("INSERT INTO users")) {
        return { rows: [{ id: ADMIN_ID, fullName: "Rajesh", email: "rajesh@acme.example", role: "super_admin" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    };

    const created = await platformTenantsPost(
      makeReq(
        "http://localhost/api/platform/tenants",
        "POST",
        {
          orgName: "Acme Corp",
          adminName: "Rajesh",
          adminEmail: "rajesh@acme.example",
          adminPassword: "StrongTempPassword@123",
          planTier: "starter",
          maxUsers: 10,
        },
        ownerToken
      )
    );
    assert.equal(created.status, 201);
  });

  it("revokes all tenant user sessions when suspending a workspace", async () => {
    const ownerToken = await makeToken(OWNER_ID);
    customHandler = (sql) => {
      if (sql.includes("FROM organizations WHERE id = $1 FOR UPDATE")) {
        return { rows: [{ id: TENANT_B, name: "Acme", planTier: "starter", isActive: true, subscriptionStatus: "active", maxUsers: 10, maxLeads: 25000, subscriptionExpiresAt: null, billingNotes: null }], rowCount: 1 };
      }
      if (sql.includes("UPDATE organizations")) {
        return { rows: [{ id: TENANT_B, isActive: false, subscriptionStatus: "suspended" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    };

    const res = await platformTenantPatch(
      makeReq(
        `http://localhost/api/platform/tenants/${TENANT_B}`,
        "PATCH",
        { isActive: false, subscriptionStatus: "suspended" },
        ownerToken
      ),
      { params: Promise.resolve({ id: TENANT_B }) }
    );
    assert.equal(res.status, 200);
    const revoked = recordedQueries.some((q) => q.sql.includes("UPDATE users SET token_version"));
    assert.equal(revoked, true);
  });

  it("enforces workspace maxUsers seat cap on POST /api/team", async () => {
    const adminToken = await makeToken(ADMIN_ID);
    customHandler = (sql) => {
      if (sql.includes('AS "maxUsers"') || sql.includes('as "maxUsers"')) {
        return { rows: [{ maxUsers: 5, activeUsers: 5 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    };

    const res = await teamPost(
      makeReq(
        "http://localhost/api/team",
        "POST",
        {
          fullName: "Extra Rep",
          email: "extra@clientb.example",
          password: "StrongPassword@123",
          role: "sales_rep",
        },
        adminToken
      )
    );
    assert.equal(res.status, 403);
  });

  it("validates RBAC, color hex, and logo URL on PATCH /api/settings/branding", async () => {
    const repToken = await makeToken(REP_ID);
    const repForbidden = await brandingPatch(
      makeReq("http://localhost/api/settings/branding", "PATCH", { name: "Hacked" }, repToken)
    );
    assert.equal(repForbidden.status, 403);

    const adminToken = await makeToken(ADMIN_ID);
    const badColor = await brandingPatch(
      makeReq("http://localhost/api/settings/branding", "PATCH", { brandPrimaryColor: "red" }, adminToken)
    );
    assert.equal(badColor.status, 400);

    const badLogo = await brandingPatch(
      makeReq("http://localhost/api/settings/branding", "PATCH", { brandLogoUrl: "javascript:alert(1)" }, adminToken)
    );
    assert.equal(badLogo.status, 400);

    customHandler = (sql) => {
      if (sql.includes("FROM organizations WHERE id = $1 LIMIT 1")) {
        return { rows: [{ name: "Client B", brandLogoUrl: null, brandPrimaryColor: null, whatsappPitchTemplate: null, supportEmail: null }], rowCount: 1 };
      }
      if (sql.includes("UPDATE organizations")) {
        return { rows: [{ id: TENANT_B, name: "Acme Sales", brandPrimaryColor: "#2563EB" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    };
    const okRes = await brandingPatch(
      makeReq(
        "http://localhost/api/settings/branding",
        "PATCH",
        { name: "Acme Sales", brandPrimaryColor: "#2563EB" },
        adminToken
      )
    );
    assert.equal(okRes.status, 200);
  });

  it("blocks deleting own/internal workspace and deletes client workspace with exact confirmName", async () => {
    const ownerToken = await makeToken(OWNER_ID);
    const ownDeleteRes = await platformTenantDelete(
      makeReq(`http://localhost/api/platform/tenants/${TENANT_A}`, "DELETE", { confirmName: "Textora" }, ownerToken),
      { params: Promise.resolve({ id: TENANT_A }) }
    );
    assert.equal(ownDeleteRes.status, 400);

    customHandler = (sql) => {
      if (sql.includes("FROM organizations WHERE id = $1 FOR UPDATE")) {
        return { rows: [{ id: TENANT_B, name: "OMkar", planTier: "trial" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    };

    const mismatchRes = await platformTenantDelete(
      makeReq(`http://localhost/api/platform/tenants/${TENANT_B}`, "DELETE", { confirmName: "Wrong" }, ownerToken),
      { params: Promise.resolve({ id: TENANT_B }) }
    );
    assert.equal(mismatchRes.status, 400);

    const okDeleteRes = await platformTenantDelete(
      makeReq(`http://localhost/api/platform/tenants/${TENANT_B}`, "DELETE", { confirmName: "OMkar" }, ownerToken),
      { params: Promise.resolve({ id: TENANT_B }) }
    );
    assert.equal(okDeleteRes.status, 200);
    assert.equal(recordedQueries.some((q) => q.sql.includes("DELETE FROM organizations WHERE id = $1")), true);
  });

  it("enforces RBAC and plan catalog cap on /api/settings/catalog", async () => {
    const repToken = await makeToken(REP_ID);
    const repForbidden = await catalogPost(
      makeReq(
        "http://localhost/api/settings/catalog",
        "POST",
        { itemType: "product", category: "SaaS", name: "CRM Pro" },
        repToken
      )
    );
    assert.equal(repForbidden.status, 403);

    const adminToken = await makeToken(ADMIN_ID);
    customHandler = (sql) => {
      if (sql.includes('as "maxCatalogItems"') || sql.includes('AS "maxCatalogItems"')) {
        return { rows: [{ maxCatalogItems: 10, activeCount: 10 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    };
    const capRes = await catalogPost(
      makeReq(
        "http://localhost/api/settings/catalog",
        "POST",
        { itemType: "product", category: "Real Estate", subcategory: "2BHK", name: "Skyline Villa" },
        adminToken
      )
    );
    assert.equal(capRes.status, 403);

    customHandler = (sql) => {
      if (sql.includes("FROM organizations WHERE id = $1 LIMIT 1")) {
        return { rows: [{ planTier: "starter", maxCatalogItems: 25 }], rowCount: 1 };
      }
      if (sql.includes("FROM tenant_catalog_items")) {
        return {
          rows: [
            {
              id: "cat-1",
              itemType: "product",
              category: "Real Estate",
              subcategory: "2BHK",
              name: "Skyline Villa",
              defaultPrice: 5000000,
              isActive: true,
              sortOrder: 0,
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    };
    const getRes = await catalogGet(makeReq("http://localhost/api/settings/catalog", "GET", undefined, repToken));
    assert.equal(getRes.status, 200);
    const body = await getRes.json();
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].category, "Real Estate");
    assert.equal(body.items[0].subcategory, "2BHK");
  });
});
