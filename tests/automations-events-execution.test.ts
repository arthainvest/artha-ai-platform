import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import { UnprocessableEntityError, ValidationError } from "@/modules/authorization/authorization.errors";
import { processClaimedDomainEvent } from "@/modules/automations/execution/workflow.executor";
import {
  classifyWorkflowError,
  computeRetryDelayMs,
} from "@/modules/automations/execution/workflow.retry";
import { runAutomationWorkerOnce } from "@/modules/automations/execution/workflow.worker";
import * as autoRepo from "@/modules/automations/automation.repository";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import * as eventRepo from "@/modules/events/event.repository";
import * as orgRepo from "@/modules/organizations/organization.repository";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";

describe("Domain event publisher & loop prevention", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sanitizes sensitive keys and enforces max chainDepth", async () => {
    const insertSpy = vi
      .spyOn(eventRepo, "insertDomainEvent")
      .mockResolvedValueOnce({} as never);

    await publishDomainEvent({} as Database, {
      organizationId: ORG_ID,
      eventType: "lead.created",
      aggregateType: "lead",
      aggregateId: "00000000-0000-4000-8000-000000000040",
      payload: {
        leadStatus: "new",
        otp: "123456",
        panNumber: "ABCDE1234F",
      },
      actorUserId: USER_ID,
      chainDepth: 0,
    });

    expect(insertSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        payload: { leadStatus: "new" },
      })
    );

    await expect(
      publishDomainEvent({} as Database, {
        organizationId: ORG_ID,
        eventType: "lead.created",
        aggregateType: "lead",
        aggregateId: "00000000-0000-4000-8000-000000000040",
        chainDepth: 10,
      })
    ).rejects.toThrow(UnprocessableEntityError);
  });

  it("prevents recursive automation-originated event loops and disabled org runs", async () => {
    const now = new Date();
    const findRulesSpy = vi.spyOn(autoRepo, "findActiveEventRules");

    const recursiveSummary = await processClaimedDomainEvent(
      {} as Database,
      {
        id: "evt-1",
        organizationId: ORG_ID,
        eventType: "notification.requested",
        schemaVersion: 1,
        aggregateType: "automation_run",
        aggregateId: "run-1",
        payload: {},
        actorType: "automation",
        actorUserId: null,
        correlationId: "corr-1",
        causationId: "evt-0",
        origin: "automation",
        chainDepth: 1,
        status: "processing",
        attemptCount: 1,
        availableAt: now,
        leaseExpiresAt: null,
        leaseToken: "lease-1",
        processedAt: null,
        lastErrorCode: null,
        createdAt: now,
        updatedAt: now,
      }
    );

    expect(recursiveSummary.matchedRules).toBe(0);
    expect(findRulesSpy).not.toHaveBeenCalled();

    // Disabled org is also skipped safely
    vi.spyOn(orgRepo, "findOrganizationById").mockResolvedValueOnce({
      id: ORG_ID,
      name: "Suspended Org",
      slug: "suspended",
      status: "suspended",
      settings: {},
      createdAt: now,
      updatedAt: now,
    });

    const disabledOrgSummary = await processClaimedDomainEvent(
      {} as Database,
      {
        id: "evt-2",
        organizationId: ORG_ID,
        eventType: "lead.created",
        schemaVersion: 1,
        aggregateType: "lead",
        aggregateId: "lead-1",
        payload: {},
        actorType: "user",
        actorUserId: USER_ID,
        correlationId: "corr-2",
        causationId: null,
        origin: "api",
        chainDepth: 0,
        status: "processing",
        attemptCount: 1,
        availableAt: now,
        leaseExpiresAt: null,
        leaseToken: "lease-2",
        processedAt: null,
        lastErrorCode: null,
        createdAt: now,
        updatedAt: now,
      }
    );
    expect(disabledOrgSummary.matchedRules).toBe(0);
  });
});

describe("Retry classification, backoff & worker cycle", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("classifies permanent vs transient errors and bounds exponential backoff", () => {
    expect(classifyWorkflowError(new ValidationError("bad")).kind).toBe(
      "permanent"
    );
    expect(classifyWorkflowError(new Error("ECONNRESET")).kind).toBe(
      "transient"
    );

    const d1 = computeRetryDelayMs(1, 5000, 300000, () => 0.5);
    const d2 = computeRetryDelayMs(2, 5000, 300000, () => 0.5);
    const d10 = computeRetryDelayMs(10, 5000, 300000, () => 1);
    expect(d1).toBeGreaterThanOrEqual(5000);
    expect(d2).toBeGreaterThan(d1);
    expect(d10).toBe(300000);
  });

  it("executes a bounded worker cycle with fenced lease completion", async () => {
    const now = new Date();
    vi.spyOn(autoRepo, "findDueScheduledRules").mockResolvedValueOnce([]);
    vi.spyOn(eventRepo, "claimDueDomainEvents").mockResolvedValueOnce([
      {
        id: "evt-worker-1",
        organizationId: ORG_ID,
        eventType: "lead.created",
        schemaVersion: 1,
        aggregateType: "lead",
        aggregateId: "lead-1",
        payload: {},
        actorType: "user",
        actorUserId: USER_ID,
        correlationId: "corr-w",
        causationId: null,
        origin: "api",
        chainDepth: 0,
        status: "processing",
        attemptCount: 1,
        availableAt: now,
        leaseExpiresAt: new Date(now.getTime() + 60000),
        leaseToken: "mock-lease",
        processedAt: null,
        lastErrorCode: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    vi.spyOn(orgRepo, "findOrganizationById").mockResolvedValueOnce({
      id: ORG_ID,
      name: "Active Org",
      slug: "active-org",
      status: "active",
      settings: {},
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(autoRepo, "findActiveEventRules").mockResolvedValueOnce([]);
    const markProcessedSpy = vi
      .spyOn(eventRepo, "markDomainEventProcessed")
      .mockResolvedValueOnce(true);

    const res = await runAutomationWorkerOnce({} as Database);
    expect(res.eventsClaimed).toBe(1);
    expect(res.eventsProcessed).toBe(1);
    expect(markProcessedSpy).toHaveBeenCalledTimes(1);
  });
});

