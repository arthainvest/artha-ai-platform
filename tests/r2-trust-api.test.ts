import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ForbiddenError,
  UnauthenticatedError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { hasPermission } from "@/modules/authorization/roles";
import { POST as credentialActionRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/credentials/[credentialId]/[action]/route";
import { POST as factActionRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/brand-facts/[factId]/[action]/route";
import { GET as trustReadinessRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/trust-readiness/route";

vi.mock("@/modules/authorization/authorization.service", () => ({
  authorizeOrganizationRequest: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue({
    remaining: 50,
    resetAt: new Date(Date.now() + 60000),
  }),
}));

describe("R2 RBAC & Trust API Security", () => {
  const orgId = "11111111-1111-4111-8111-111111111111";
  const profId = "22222222-2222-4222-8222-222222222222";
  const itemId = "33333333-3333-4333-8333-333333333333";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces least-privilege R2 RBAC permissions", () => {
    expect(hasPermission("viewer", "credentials:read")).toBe(true);
    expect(hasPermission("viewer", "credentials:create")).toBe(false);
    expect(hasPermission("viewer", "credentials:read_evidence")).toBe(false);

    expect(hasPermission("agent", "credentials:submit")).toBe(true);
    expect(hasPermission("agent", "credentials:review")).toBe(false);
    expect(hasPermission("agent", "disclosures:review")).toBe(false);
    expect(hasPermission("agent", "brand_facts:review")).toBe(false);

    expect(hasPermission("manager", "credentials:review")).toBe(true);
    expect(hasPermission("manager", "credentials:read_evidence")).toBe(true);
    expect(hasPermission("admin", "credentials:revoke")).toBe(true);
  });

  it("blocks unauthenticated and unauthorized R2 trust mutations", async () => {
    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new UnauthenticatedError()
    );
    const unauth = await trustReadinessRoute(
      new Request(
        `http://localhost/api/organizations/${orgId}/professionals/${profId}/trust-readiness`
      ),
      { params: Promise.resolve({ organizationId: orgId, professionalId: profId }) }
    );
    expect(unauth.status).toBe(401);

    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new ForbiddenError("Missing required permission: credentials:review")
    );
    const forbiddenCred = await credentialActionRoute(
      new Request(
        `http://localhost/api/organizations/${orgId}/professionals/${profId}/credentials/${itemId}/approve`,
        { method: "POST", body: JSON.stringify({ versionId: itemId }) }
      ),
      {
        params: Promise.resolve({
          organizationId: orgId,
          professionalId: profId,
          credentialId: itemId,
          action: "approve",
        }),
      }
    );
    expect(forbiddenCred.status).toBe(403);

    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new ForbiddenError("Missing required permission: brand_facts:review")
    );
    const forbiddenFact = await factActionRoute(
      new Request(
        `http://localhost/api/organizations/${orgId}/professionals/${profId}/brand-facts/${itemId}/approve`,
        { method: "POST", body: JSON.stringify({ versionId: itemId }) }
      ),
      {
        params: Promise.resolve({
          organizationId: orgId,
          professionalId: profId,
          factId: itemId,
          action: "approve",
        }),
      }
    );
    expect(forbiddenFact.status).toBe(403);
  });
});

