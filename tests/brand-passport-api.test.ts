import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ForbiddenError,
  UnauthenticatedError,
} from "@/modules/authorization/authorization.errors";
import {
  authorizeOrganizationRequest,
  requireAuthenticatedUser,
} from "@/modules/authorization/authorization.service";
import { hasPermission } from "@/modules/authorization/roles";
import { GET as getVerticals } from "@/app/api/verticals/route";
import { POST as createProfRoute } from "@/app/api/organizations/[organizationId]/professionals/route";
import { PATCH as patchDraftRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/brand-passport/draft/route";
import { POST as approveBrandRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/brand-passport/approve/route";

vi.mock("@/modules/authorization/authorization.service", () => ({
  authorizeOrganizationRequest: vi.fn(),
  requireAuthenticatedUser: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue({
    remaining: 50,
    resetAt: new Date(Date.now() + 60000),
  }),
}));

describe("R1 RBAC & Brand Passport API Security", () => {
  const orgId = "11111111-1111-4111-8111-111111111111";
  const profId = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces least-privilege R1 RBAC matrix", () => {
    expect(hasPermission("viewer", "professionals:read")).toBe(true);
    expect(hasPermission("viewer", "professionals:create")).toBe(false);
    expect(hasPermission("viewer", "brand_passport:update")).toBe(false);

    expect(hasPermission("agent", "brand_passport:update")).toBe(true);
    expect(hasPermission("agent", "brand_passport:submit")).toBe(true);
    expect(hasPermission("agent", "brand_passport:approve")).toBe(false);

    expect(hasPermission("manager", "brand_passport:approve")).toBe(true);
    expect(hasPermission("admin", "professionals:archive")).toBe(true);
  });

  it("serves enabled verticals only to authenticated users", async () => {
    vi.mocked(requireAuthenticatedUser).mockRejectedValueOnce(
      new UnauthenticatedError()
    );
    const unauth = await getVerticals(
      new Request("http://localhost/api/verticals")
    );
    expect(unauth.status).toBe(401);

    vi.mocked(requireAuthenticatedUser).mockResolvedValueOnce({
      id: "user-1",
    } as never);
    const ok = await getVerticals(
      new Request("http://localhost/api/verticals?enabledOnly=true")
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { verticals: Array<{ id: string }> };
    expect(body.verticals.map((v) => v.id)).toEqual(["mfd"]);
  });

  it("rejects unauthorized professional creation, oversized drafts, and unauthorized approvals", async () => {
    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new ForbiddenError("Missing required permission: professionals:create")
    );
    const res1 = await createProfRoute(
      new Request(`http://localhost/api/organizations/${orgId}/professionals`, {
        method: "POST",
        body: JSON.stringify({ displayName: "Asha" }),
      }),
      { params: Promise.resolve({ organizationId: orgId }) }
    );
    expect(res1.status).toBe(403);

    vi.mocked(authorizeOrganizationRequest).mockResolvedValueOnce({
      user: { id: "user-1" },
      organization: { id: orgId, status: "active" },
      role: "agent",
    } as never);
    const hugeBody = JSON.stringify({
      profileData: { biography: "x".repeat(1_200_000) },
    });
    const res2 = await patchDraftRoute(
      new Request(
        `http://localhost/api/organizations/${orgId}/professionals/${profId}/brand-passport/draft`,
        {
          method: "PATCH",
          headers: { "content-length": String(hugeBody.length) },
          body: hugeBody,
        }
      ),
      { params: Promise.resolve({ organizationId: orgId, professionalId: profId }) }
    );
    expect(res2.status).toBe(413);

    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new ForbiddenError("Missing required permission: brand_passport:approve")
    );
    const res3 = await approveBrandRoute(
      new Request(
        `http://localhost/api/organizations/${orgId}/professionals/${profId}/brand-passport/approve`,
        {
          method: "POST",
          body: JSON.stringify({ versionId: profId }),
        }
      ),
      { params: Promise.resolve({ organizationId: orgId, professionalId: profId }) }
    );
    expect(res3.status).toBe(403);
  });
});

