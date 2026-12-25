import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as activateRoute } from "@/app/api/organizations/[organizationId]/automations/[automationId]/activate/route";
import { POST as dryRunRoute } from "@/app/api/organizations/[organizationId]/automations/[automationId]/dry-run/route";
import { DELETE as archiveRoute } from "@/app/api/organizations/[organizationId]/automations/[automationId]/route";
import { POST as triggerRoute } from "@/app/api/organizations/[organizationId]/automations/[automationId]/trigger/route";
import {
  GET as listRulesRoute,
  POST as createRuleRoute,
} from "@/app/api/organizations/[organizationId]/automations/route";
import { GET as getRunRoute } from "@/app/api/organizations/[organizationId]/automations/runs/[runId]/route";
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "@/modules/authorization/authorization.errors";
import * as authService from "@/modules/authorization/authorization.service";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import * as autoService from "@/modules/automations/automation.service";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const RULE_ID = "00000000-0000-4000-8000-000000000110";
const RUN_ID = "00000000-0000-4000-8000-000000000120";

const mockAuthCtx: AuthorizedRequestContext = {
  user: {
    id: USER_ID,
    email: "admin@example.com",
    fullName: "Admin",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  organization: {
    id: ORG_ID,
    name: "Artha Invest",
    slug: "artha-invest",
    status: "active",
    settings: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  membership: {
    id: "00000000-0000-4000-8000-000000000099",
    organizationId: ORG_ID,
    userId: USER_ID,
    role: "admin",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  role: "admin",
};

const mockRule = {
  id: RULE_ID,
  organizationId: ORG_ID,
  name: "Auto Follow-up",
  description: null,
  triggerType: "event",
  triggerConfig: { eventType: "lead.created" },
  conditions: {},
  actions: [
    {
      type: "create_follow_up_task" as const,
      title: "Call new lead",
      dueInHours: 24,
      priority: "medium" as const,
    },
  ],
  status: "draft" as const,
  version: 1,
  nextRunAt: null,
  lastScheduledAt: null,
  archivedAt: null,
  createdBy: USER_ID,
  updatedBy: USER_ID,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("Automation API routes", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("enforces 401, 403, and 404 on automation routes", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new UnauthenticatedError()
    );
    const unauth = await listRulesRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/automations`),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(unauth.status).toBe(401);

    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new ForbiddenError("Missing required permission: automations:execute")
    );
    const forbid = await triggerRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/automations/${RULE_ID}/trigger`,
        { method: "POST" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, automationId: RULE_ID }) }
    );
    expect(forbid.status).toBe(403);

    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValueOnce(
      mockAuthCtx
    );
    vi.spyOn(autoService, "getAutomationRunDetails").mockRejectedValueOnce(
      new NotFoundError("Automation run not found")
    );
    const notFound = await getRunRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/automations/runs/${RUN_ID}`
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, runId: RUN_ID }) }
    );
    expect(notFound.status).toBe(404);
  });

  it("handles rule creation (201), activation, dry-run, manual trigger (202), and archive", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValue(
      mockAuthCtx
    );
    vi.spyOn(autoService, "createAutomationRule").mockResolvedValueOnce(mockRule);

    const createRes = await createRuleRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/automations`, {
        method: "POST",
        body: JSON.stringify({ name: "Auto Follow-up" }),
      }),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(createRes.status).toBe(201);

    vi.spyOn(autoService, "activateAutomationRule").mockResolvedValueOnce({
      ...mockRule,
      status: "active",
    });
    const actRes = await activateRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/automations/${RULE_ID}/activate`,
        { method: "POST" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, automationId: RULE_ID }) }
    );
    expect(actRes.status).toBe(200);

    vi.spyOn(autoService, "dryRunAutomationRule").mockResolvedValueOnce({
      simulation: true,
      ruleId: RULE_ID,
      ruleVersion: 1,
      triggerMatched: true,
      conditionsMatched: true,
      wouldExecuteActions: mockRule.actions,
    });
    const dryRes = await dryRunRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/automations/${RULE_ID}/dry-run`,
        { method: "POST", body: JSON.stringify({ context: {} }) }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, automationId: RULE_ID }) }
    );
    expect(dryRes.status).toBe(200);

    vi.spyOn(autoService, "triggerAutomationRuleManually").mockResolvedValueOnce(
      { eventId: "evt-1", ruleId: RULE_ID }
    );
    const trigRes = await triggerRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/automations/${RULE_ID}/trigger`,
        { method: "POST" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, automationId: RULE_ID }) }
    );
    expect(trigRes.status).toBe(202);

    vi.spyOn(autoService, "archiveAutomationRule").mockResolvedValueOnce({
      ...mockRule,
      status: "archived",
      archivedAt: new Date(),
    });
    const archRes = await archiveRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/automations/${RULE_ID}`,
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, automationId: RULE_ID }) }
    );
    expect(archRes.status).toBe(200);
  });
});

