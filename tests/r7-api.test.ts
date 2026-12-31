import { describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { GET as getProfAnalyticsRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/analytics/route";
import { GET as getOrgAnalyticsRoute } from "@/app/api/organizations/[organizationId]/analytics/route";
import { POST as createCampaignRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/campaigns/route";
import { POST as generateReportRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/growth-reports/route";
import { POST as publicEventsRoute } from "@/app/api/public/trust-pages/[slug]/events/route";
import { GET as resolveLinkRoute } from "@/app/api/public/links/[shortCode]/route";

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

describe("R7 Analytics, Attribution & Reports API Security", () => {
  it("fails closed with 401 when unauthenticated on protected R7 endpoints", async () => {
    vi.mocked(authorizeOrganizationRequest).mockRejectedValue(
      new UnauthenticatedError("Authentication required")
    );

    const orgId = "00000000-0000-4000-8000-000000000001";
    const profId = "00000000-0000-4000-8000-000000000002";

    expect(
      (
        await getOrgAnalyticsRoute(new Request("http://localhost/api"), {
          params: Promise.resolve({ organizationId: orgId }),
        })
      ).status
    ).toBe(401);

    expect(
      (
        await getProfAnalyticsRoute(new Request("http://localhost/api"), {
          params: Promise.resolve({
            organizationId: orgId,
            professionalId: profId,
          }),
        })
      ).status
    ).toBe(401);

    expect(
      (
        await createCampaignRoute(
          new Request("http://localhost/api", { method: "POST", body: "{}" }),
          {
            params: Promise.resolve({
              organizationId: orgId,
              professionalId: profId,
            }),
          }
        )
      ).status
    ).toBe(401);

    expect(
      (
        await generateReportRoute(
          new Request("http://localhost/api", { method: "POST", body: "{}" }),
          {
            params: Promise.resolve({
              organizationId: orgId,
              professionalId: profId,
            }),
          }
        )
      ).status
    ).toBe(401);
  });

  it("rejects fabricated outcome events and invalid shortCodes on public routes", async () => {
    const badEvent = await publicEventsRoute(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ eventType: "lead.converted" }),
      }),
      { params: Promise.resolve({ slug: "asha-mehta" }) }
    );
    expect(badEvent.status).toBe(400);

    const badLink = await resolveLinkRoute(new Request("http://localhost/api"), {
      params: Promise.resolve({ shortCode: "bad!" }),
    });
    expect(badLink.status).toBe(400);
  });
});

