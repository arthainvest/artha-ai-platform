import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasPermission } from "@/modules/authorization/roles";
import { UnauthenticatedError } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { GET as getTasks } from "@/app/api/organizations/[organizationId]/tasks/route";
import { GET as getUnreadCount } from "@/app/api/organizations/[organizationId]/notifications/unread-count/route";
import { POST as withdrawConsent } from "@/app/api/organizations/[organizationId]/contacts/[contactId]/consents/withdraw/route";

vi.mock("@/modules/authorization/authorization.service", () => ({
  authorizeOrganizationRequest: vi.fn(),
}));

describe("B8 RBAC & API Route Security", () => {
  const orgId = "11111111-1111-4111-8111-111111111111";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces least-privilege RBAC for tasks, notifications, consent, and communications", () => {
    expect(hasPermission("viewer", "tasks:complete")).toBe(false);
    expect(hasPermission("viewer", "consent:manage")).toBe(false);
    expect(hasPermission("viewer", "notifications:read")).toBe(true);
    expect(hasPermission("viewer", "notifications:manage_own")).toBe(false);

    expect(hasPermission("agent", "tasks:assign")).toBe(false);
    expect(hasPermission("agent", "tasks:complete")).toBe(true);
    expect(hasPermission("agent", "consent:manage")).toBe(true);

    expect(hasPermission("manager", "tasks:assign")).toBe(true);
    expect(hasPermission("manager", "communications:read")).toBe(true);
    expect(hasPermission("manager", "communications:manage")).toBe(false);
    expect(hasPermission("admin", "communications:manage")).toBe(true);
  });

  it("returns 401 for unauthenticated requests across B8 endpoints", async () => {
    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new UnauthenticatedError("Authentication required")
    );
    const res1 = await getTasks(
      new Request(`http://localhost/api/organizations/${orgId}/tasks`),
      { params: Promise.resolve({ organizationId: orgId }) }
    );
    expect(res1.status).toBe(401);

    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new UnauthenticatedError("Authentication required")
    );
    const res2 = await getUnreadCount(
      new Request(
        `http://localhost/api/organizations/${orgId}/notifications/unread-count`
      ),
      { params: Promise.resolve({ organizationId: orgId }) }
    );
    expect(res2.status).toBe(401);

    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new UnauthenticatedError("Authentication required")
    );
    const res3 = await withdrawConsent(
      new Request(
        `http://localhost/api/organizations/${orgId}/contacts/22222222-2222-4222-8222-222222222222/consents/withdraw`,
        { method: "POST", body: JSON.stringify({}) }
      ),
      {
        params: Promise.resolve({
          organizationId: orgId,
          contactId: "22222222-2222-4222-8222-222222222222",
        }),
      }
    );
    expect(res3.status).toBe(401);
  });
});

