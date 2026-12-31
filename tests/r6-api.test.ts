import { describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { GET as listEnquiriesRoute } from "@/app/api/organizations/[organizationId]/enquiries/route";
import { GET as listAppointmentsRoute } from "@/app/api/organizations/[organizationId]/appointments/route";
import { POST as apptActionRoute } from "@/app/api/organizations/[organizationId]/appointments/[appointmentId]/[action]/route";
import { POST as publicEnquiryRoute } from "@/app/api/public/trust-pages/[slug]/enquiries/route";
import { GET as manageApptTokenRoute } from "@/app/api/public/appointments/manage/[token]/route";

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

describe("R6 Enquiries & Appointments API Security", () => {
  it("fails closed with 401 when unauthenticated on protected R6 endpoints", async () => {
    vi.mocked(authorizeOrganizationRequest).mockRejectedValue(
      new UnauthenticatedError("Authentication required")
    );

    const orgId = "00000000-0000-4000-8000-000000000001";
    const apptId = "00000000-0000-4000-8000-000000000002";

    const r1 = await listEnquiriesRoute(new Request("http://localhost/api"), {
      params: Promise.resolve({ organizationId: orgId }),
    });
    expect(r1.status).toBe(401);

    const r2 = await listAppointmentsRoute(new Request("http://localhost/api"), {
      params: Promise.resolve({ organizationId: orgId }),
    });
    expect(r2.status).toBe(401);

    const r3 = await apptActionRoute(
      new Request("http://localhost/api", { method: "POST", body: "{}" }),
      {
        params: Promise.resolve({
          organizationId: orgId,
          appointmentId: apptId,
          action: "cancel",
        }),
      }
    );
    expect(r3.status).toBe(401);
  });

  it("rejects invalid public enquiry payloads and invalid management tokens", async () => {
    const badEnquiry = await publicEnquiryRoute(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "A", privacyNoticeAcknowledged: false }),
      }),
      { params: Promise.resolve({ slug: "asha-mehta" }) }
    );
    expect(badEnquiry.status).toBe(400);

    const badToken = await manageApptTokenRoute(new Request("http://localhost/api"), {
      params: Promise.resolve({ token: "short" }),
    });
    expect(badToken.status).toBe(403);
  });
});

