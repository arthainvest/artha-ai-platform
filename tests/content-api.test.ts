import { describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { GET as getBrandTwinRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/brand-twin/route";
import { GET as getBrandTwinReadinessRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/brand-twin/readiness/route";
import { POST as createContentRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/contents/route";
import { POST as contentActionRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/contents/[contentId]/[action]/route";
import { GET as exportContentRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/contents/[contentId]/export/route";

vi.mock("@/modules/authorization/authorization.service", () => ({
  authorizeOrganizationRequest: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue({
    remaining: 50,
    resetAt: new Date(Date.now() + 60000),
  }),
  extractTrustedClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

describe("R4 Brand Twin & Content Studio API Route Security", () => {
  it("fails closed with 401 when unauthenticated on all R4 endpoints", async () => {
    vi.mocked(authorizeOrganizationRequest).mockRejectedValue(
      new UnauthenticatedError("Authentication required")
    );

    const orgId = "00000000-0000-4000-8000-000000000001";
    const profId = "00000000-0000-4000-8000-000000000002";
    const contentId = "00000000-0000-4000-8000-000000000003";

    const r1 = await getBrandTwinRoute(new Request("http://localhost/api"), {
      params: Promise.resolve({ organizationId: orgId, professionalId: profId }),
    });
    expect(r1.status).toBe(401);

    const r2 = await getBrandTwinReadinessRoute(new Request("http://localhost/api"), {
      params: Promise.resolve({ organizationId: orgId, professionalId: profId }),
    });
    expect(r2.status).toBe(401);

    const r3 = await createContentRoute(
      new Request("http://localhost/api", { method: "POST", body: "{}" }),
      { params: Promise.resolve({ organizationId: orgId, professionalId: profId }) }
    );
    expect(r3.status).toBe(401);

    const r4 = await contentActionRoute(
      new Request("http://localhost/api", { method: "POST", body: "{}" }),
      {
        params: Promise.resolve({
          organizationId: orgId,
          professionalId: profId,
          contentId,
          action: "generate",
        }),
      }
    );
    expect(r4.status).toBe(401);

    const r5 = await exportContentRoute(new Request("http://localhost/api"), {
      params: Promise.resolve({
        organizationId: orgId,
        professionalId: profId,
        contentId,
      }),
    });
    expect(r5.status).toBe(401);
  });

  it("returns 404 for unknown content action", async () => {
    const now = new Date();
    const orgId = "00000000-0000-4000-8000-000000000001";
    const userId = "00000000-0000-4000-8000-000000000010";
    vi.mocked(authorizeOrganizationRequest).mockResolvedValue({
      user: {
        id: userId,
        email: "asha@example.com",
        fullName: "Asha Mehta",
        status: "active",
        createdAt: now,
        updatedAt: now,
      },
      organization: {
        id: orgId,
        name: "Mehta FinServe",
        slug: "mehta-finserve",
        status: "active",
        settings: {},
        createdAt: now,
        updatedAt: now,
      },
      membership: {
        id: "mem-1",
        organizationId: orgId,
        userId,
        role: "owner",
        status: "active",
        createdAt: now,
        updatedAt: now,
      },
      role: "owner",
    });

    const res = await contentActionRoute(
      new Request("http://localhost/api", { method: "POST", body: "{}" }),
      {
        params: Promise.resolve({
          organizationId: orgId,
          professionalId: "00000000-0000-4000-8000-000000000002",
          contentId: "00000000-0000-4000-8000-000000000003",
          action: "publish",
        }),
      }
    );
    expect(res.status).toBe(404);
  });
});
