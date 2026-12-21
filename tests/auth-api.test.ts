import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as getMe } from "@/app/api/auth/me/route";
import {
  GET as listOrgs,
  POST as createOrg,
} from "@/app/api/organizations/route";
import { GET as getOrgById } from "@/app/api/organizations/[organizationId]/route";
import { POST as clerkWebhook } from "@/app/api/webhooks/clerk/route";
import {
  ConflictError,
  ForbiddenError,
  UnauthenticatedError,
} from "@/modules/authorization/authorization.errors";
import * as authService from "@/modules/authorization/authorization.service";
import * as identityService from "@/modules/identity/identity.service";
import * as orgService from "@/modules/organizations/organization.service";
import * as webhooks from "@clerk/nextjs/webhooks";

vi.mock("@clerk/nextjs/webhooks", () => ({
  verifyWebhook: vi.fn(),
}));

const MOCK_USER = {
  id: "00000000-0000-4000-8000-000000000111",
  email: "owner@example.com",
  fullName: "Owner User",
  status: "active" as const,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

const MOCK_ORG = {
  id: "00000000-0000-4000-8000-000000000222",
  name: "Artha Wealth",
  slug: "artha-wealth",
  status: "active" as const,
  role: "owner" as const,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("Protected Auth & Organization API routes", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET /api/auth/me returns 401 when unauthenticated", async () => {
    vi.spyOn(authService, "requireAuthenticatedUser").mockRejectedValueOnce(
      new UnauthenticatedError()
    );

    const res = await getMe();
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHENTICATED");
  });

  it("GET /api/auth/me returns 200 with safe user fields", async () => {
    vi.spyOn(authService, "requireAuthenticatedUser").mockResolvedValueOnce(
      MOCK_USER
    );

    const res = await getMe();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: Record<string, unknown> };
    expect(body.user.email).toBe("owner@example.com");
    expect(body.user).not.toHaveProperty("externalAuthId");
  });

  it("GET /api/organizations returns only user's organizations", async () => {
    vi.spyOn(authService, "requireAuthenticatedUser").mockResolvedValueOnce(
      MOCK_USER
    );
    vi.spyOn(orgService, "listUserOrganizations").mockResolvedValueOnce([
      MOCK_ORG,
    ]);

    const res = await listOrgs();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { organizations: unknown[] };
    expect(body.organizations).toHaveLength(1);
  });

  it("POST /api/organizations rejects invalid JSON with 400", async () => {
    vi.spyOn(authService, "requireAuthenticatedUser").mockResolvedValueOnce(
      MOCK_USER
    );

    const req = new Request("http://localhost/api/organizations", {
      method: "POST",
      body: "{bad-json",
    });

    const res = await createOrg(req);
    expect(res.status).toBe(400);
  });

  it("POST /api/organizations returns 201 and ignores forged ownerUserId", async () => {
    vi.spyOn(authService, "requireAuthenticatedUser").mockResolvedValueOnce(
      MOCK_USER
    );
    const createSpy = vi
      .spyOn(orgService, "createOrganization")
      .mockResolvedValueOnce(MOCK_ORG);

    const req = new Request("http://localhost/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Artha Wealth",
        slug: "artha-wealth",
        ownerUserId: "00000000-0000-4000-8000-999999999999",
        role: "admin",
      }),
    });

    const res = await createOrg(req);
    expect(res.status).toBe(201);
    expect(createSpy).toHaveBeenCalledWith(
      MOCK_USER,
      expect.objectContaining({
        name: "Artha Wealth",
        slug: "artha-wealth",
      })
    );
  });

  it("POST /api/organizations returns 409 on slug conflict", async () => {
    vi.spyOn(authService, "requireAuthenticatedUser").mockResolvedValueOnce(
      MOCK_USER
    );
    vi.spyOn(orgService, "createOrganization").mockRejectedValueOnce(
      new ConflictError("An organization with this slug already exists")
    );

    const req = new Request("http://localhost/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Artha Wealth", slug: "artha-wealth" }),
    });

    const res = await createOrg(req);
    expect(res.status).toBe(409);
  });

  it("GET /api/organizations/[organizationId] returns 403 for non-member", async () => {
    vi.spyOn(authService, "requireAuthenticatedUser").mockResolvedValueOnce(
      MOCK_USER
    );
    vi.spyOn(orgService, "getOrganizationForUser").mockRejectedValueOnce(
      new ForbiddenError("You do not have access to this organization")
    );

    const res = await getOrgById(
      new Request(`http://localhost/api/organizations/${MOCK_ORG.id}`),
      { params: Promise.resolve({ organizationId: MOCK_ORG.id }) }
    );
    expect(res.status).toBe(403);
  });

  it("POST /api/webhooks/clerk rejects invalid signature with 400", async () => {
    const prevSecret = process.env.CLERK_WEBHOOK_SECRET;
    process.env.CLERK_WEBHOOK_SECRET = "whsec_test_placeholder";
    vi.mocked(webhooks.verifyWebhook).mockRejectedValueOnce(
      new Error("Invalid signature")
    );

    try {
      const req = new NextRequest("http://localhost/api/webhooks/clerk", {
        method: "POST",
        body: "{}",
      });
      const res = await clerkWebhook(req);
      expect(res.status).toBe(400);
    } finally {
      if (prevSecret !== undefined) {
        process.env.CLERK_WEBHOOK_SECRET = prevSecret;
      } else {
        delete process.env.CLERK_WEBHOOK_SECRET;
      }
    }
  });

  it("POST /api/webhooks/clerk syncs verified user.created event", async () => {
    const prevSecret = process.env.CLERK_WEBHOOK_SECRET;
    process.env.CLERK_WEBHOOK_SECRET = "whsec_test_placeholder";

    vi.mocked(webhooks.verifyWebhook).mockResolvedValueOnce({
      type: "user.created",
      data: {
        id: "user_clerk_webhook_1",
        first_name: "Kiran",
        last_name: "Patel",
        username: null,
        primary_email_address_id: "email_1",
        email_addresses: [
          {
            id: "email_1",
            email_address: "kiran.patel@example.com",
            verification: { status: "verified" },
          },
        ],
      },
    } as never);

    const syncSpy = vi
      .spyOn(identityService, "syncVerifiedIdentity")
      .mockResolvedValueOnce(MOCK_USER);

    try {
      const req = new NextRequest("http://localhost/api/webhooks/clerk", {
        method: "POST",
        body: "{}",
      });
      const res = await clerkWebhook(req);
      expect(res.status).toBe(200);
      expect(syncSpy).toHaveBeenCalledWith({
        providerUserId: "user_clerk_webhook_1",
        email: "kiran.patel@example.com",
        emailVerified: true,
        fullName: "Kiran Patel",
      });
    } finally {
      if (prevSecret !== undefined) {
        process.env.CLERK_WEBHOOK_SECRET = prevSecret;
      } else {
        delete process.env.CLERK_WEBHOOK_SECRET;
      }
    }
  });
});
