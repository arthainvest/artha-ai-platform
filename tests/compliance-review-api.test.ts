import { describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { POST as runPreflightRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/contents/[contentId]/versions/[versionId]/preflight/route";
import { POST as submitReviewRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/contents/[contentId]/versions/[versionId]/review/route";
import { POST as authorizePubRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/contents/[contentId]/versions/[versionId]/publication/route";
import { POST as decideReviewRoute } from "@/app/api/organizations/[organizationId]/compliance/reviews/[reviewRequestId]/decision/route";
import { POST as ackFindingRoute } from "@/app/api/organizations/[organizationId]/compliance/findings/[findingId]/acknowledge/route";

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

describe("R5 Compliance, Review & Publication API Security", () => {
  it("fails closed with 401 when unauthenticated on all R5 endpoints", async () => {
    vi.mocked(authorizeOrganizationRequest).mockRejectedValue(
      new UnauthenticatedError("Authentication required")
    );

    const orgId = "00000000-0000-4000-8000-000000000001";
    const profId = "00000000-0000-4000-8000-000000000002";
    const contentId = "00000000-0000-4000-8000-000000000003";
    const versionId = "00000000-0000-4000-8000-000000000004";
    const reviewRequestId = "00000000-0000-4000-8000-000000000005";
    const findingId = "00000000-0000-4000-8000-000000000006";

    const r1 = await runPreflightRoute(
      new Request("http://localhost/api", { method: "POST", body: "{}" }),
      {
        params: Promise.resolve({
          organizationId: orgId,
          professionalId: profId,
          contentId,
          versionId,
        }),
      }
    );
    expect(r1.status).toBe(401);

    const r2 = await submitReviewRoute(
      new Request("http://localhost/api", { method: "POST", body: "{}" }),
      {
        params: Promise.resolve({
          organizationId: orgId,
          professionalId: profId,
          contentId,
          versionId,
        }),
      }
    );
    expect(r2.status).toBe(401);

    const r3 = await authorizePubRoute(
      new Request("http://localhost/api", { method: "POST", body: "{}" }),
      {
        params: Promise.resolve({
          organizationId: orgId,
          professionalId: profId,
          contentId,
          versionId,
        }),
      }
    );
    expect(r3.status).toBe(401);

    const r4 = await decideReviewRoute(
      new Request("http://localhost/api", { method: "POST", body: "{}" }),
      {
        params: Promise.resolve({
          organizationId: orgId,
          reviewRequestId,
        }),
      }
    );
    expect(r4.status).toBe(401);

    const r5 = await ackFindingRoute(
      new Request("http://localhost/api", { method: "POST", body: "{}" }),
      {
        params: Promise.resolve({
          organizationId: orgId,
          findingId,
        }),
      }
    );
    expect(r5.status).toBe(401);
  });
});

