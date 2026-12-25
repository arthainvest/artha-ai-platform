import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import * as autoRepo from "@/modules/automations/automation.repository";
import { createAutomationRuleSchema } from "@/modules/automations/automation.schemas";
import { dryRunAutomationRule } from "@/modules/automations/automation.service";
import { evaluateConditions } from "@/modules/automations/conditions/condition.evaluator";
import { conditionDefinitionSchema } from "@/modules/automations/conditions/condition.schemas";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const RULE_ID = "00000000-0000-4000-8000-000000000110";

const mockCtx: AuthorizedRequestContext = {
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

describe("Automation rule validation & prototype-pollution guard", () => {
  it("accepts valid event and scheduled rules", () => {
    const validEvent = createAutomationRuleSchema.safeParse({
      name: "Follow up on qualified leads",
      triggerType: "event",
      triggerConfig: { eventType: "lead.status_changed" },
      conditions: {
        all: [{ field: "lead.status", operator: "equals", value: "qualified" }],
      },
      actions: [
        {
          type: "create_follow_up_task",
          title: "Call qualified lead",
          dueInHours: 24,
          priority: "high",
        },
      ],
    });
    expect(validEvent.success).toBe(true);

    const validScheduled = createAutomationRuleSchema.safeParse({
      name: "Periodic reminder",
      triggerType: "scheduled",
      triggerConfig: { scheduleKind: "interval_minutes", intervalMinutes: 60 },
      actions: [
        {
          type: "enqueue_internal_notification",
          recipientType: "org_admins",
          title: "Hourly digest",
          bodyTemplate: "Check pending tasks",
        },
      ],
    });
    expect(validScheduled.success).toBe(true);
  });

  it("rejects invalid triggers, unsupported actions, excessive nesting, and prototype keys", () => {
    expect(
      createAutomationRuleSchema.safeParse({
        name: "Bad trigger",
        triggerType: "event",
        triggerConfig: { eventType: "nonexistent.event" },
        actions: [{ type: "add_lead_note", description: "hi" }],
      }).success
    ).toBe(false);

    expect(
      createAutomationRuleSchema.safeParse({
        name: "Bad action",
        triggerType: "manual",
        actions: [{ type: "execute_shell_command", cmd: "rm -rf" }],
      }).success
    ).toBe(false);

    // Excessive nesting depth (>5)
    const deep = {
      all: [
        {
          all: [
            {
              all: [
                {
                  all: [
                    {
                      all: [
                        {
                          all: [
                            {
                              field: "lead.status",
                              operator: "equals",
                              value: "new",
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(conditionDefinitionSchema.safeParse(deep).success).toBe(false);

    // Prototype pollution attempt via constructor / prototype key
    const protoObj = JSON.parse(
      '{"constructor":{"polluted":true},"field":"lead.status","operator":"equals","value":"new"}'
    ) as Record<string, unknown>;
    expect(conditionDefinitionSchema.safeParse(protoObj).success).toBe(false);
  });
});

describe("Deterministic condition evaluator", () => {
  it("evaluates all/any groups, string operators, null/missing, and exact decimal money", () => {
    const def = {
      all: [
        {
          any: [
            { field: "lead.status", operator: "equals", value: "qualified" },
            { field: "ai.intent", operator: "in", value: ["lead_creation", "product_inquiry"] },
          ],
        },
        {
          field: "lead.budgetMin",
          operator: "greater_than_or_equal",
          value: "100000.00",
        },
        { field: "lead.productInterest", operator: "contains", value: "mutual" },
        { field: "lead.assignedUserId", operator: "not_exists" },
      ],
    };

    expect(
      evaluateConditions(def, {
        "lead.status": "qualified",
        "lead.budgetMin": "250000.50",
        "lead.productInterest": "Equity Mutual Funds",
        "lead.assignedUserId": null,
      })
    ).toBe(true);

    // Missing or lower budget fails
    expect(
      evaluateConditions(def, {
        "lead.status": "qualified",
        "lead.budgetMin": "99999.99",
        "lead.productInterest": "Equity Mutual Funds",
      })
    ).toBe(false);

    // Strict type checking: string "5" does not equal number 5
    expect(
      evaluateConditions(
        { field: "ai.confidence", operator: "equals", value: 0.9 },
        { "ai.confidence": "0.9" as unknown as number }
      )
    ).toBe(false);
  });
});

describe("Dry-run simulation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("simulates rule evaluation without mutating database", async () => {
    const now = new Date();
    vi.spyOn(autoRepo, "findAutomationRuleById").mockResolvedValueOnce({
      id: RULE_ID,
      organizationId: ORG_ID,
      name: "Escalate complaints",
      description: null,
      triggerType: "event",
      triggerConfig: { eventType: "ai.intent_classified" },
      conditions: {
        all: [{ field: "ai.intent", operator: "equals", value: "complaint" }],
      },
      actions: [{ type: "request_human_handoff", reason: "Complaint detected" }],
      status: "draft",
      version: 1,
      nextRunAt: null,
      lastScheduledAt: null,
      archivedAt: null,
      createdBy: USER_ID,
      updatedBy: USER_ID,
      createdAt: now,
      updatedAt: now,
    });

    const sim = await dryRunAutomationRule(
      mockCtx,
      RULE_ID,
      {
        eventType: "ai.intent_classified",
        context: { "ai.intent": "complaint" },
      },
      {} as Database
    );

    expect(sim.simulation).toBe(true);
    expect(sim.triggerMatched).toBe(true);
    expect(sim.conditionsMatched).toBe(true);
    expect(sim.wouldExecuteActions).toHaveLength(1);
  });
});

