import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import * as activityService from "@/modules/activities/activity.service";
import * as auditService from "@/modules/audit/audit.service";
import * as eventPublisher from "@/modules/events/event.publisher";
import { sanitizeAuditMetadata } from "@/modules/audit/audit.service";
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import * as contactRepo from "@/modules/contacts/contact.repository";
import * as leadRepo from "@/modules/leads/lead.repository";
import {
  createLeadSchema,
  normalizeMonetaryAmount,
  toMinorUnits,
  updateLeadSchema,
} from "@/modules/leads/lead.schemas";
import {
  archiveLead,
  assignLead,
  changeLeadStatus,
  createLead,
  updateLead,
} from "@/modules/leads/lead.service";
import { evaluateLeadTransition } from "@/modules/leads/lead.transitions";
import * as orgRepo from "@/modules/organizations/organization.repository";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const CONTACT_ID = "00000000-0000-4000-8000-000000000030";
const LEAD_ID = "00000000-0000-4000-8000-000000000040";

const mockContext: AuthorizedRequestContext = {
  user: {
    id: USER_ID,
    email: "advisor@example.com",
    fullName: "Advisor",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  organization: {
    id: ORG_ID,
    name: "Artha Org",
    slug: "artha-org",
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

function createMockTxDb() {
  return {
    transaction: async <T>(fn: (tx: Database) => Promise<T>) =>
      fn({} as Database),
  } as unknown as Database;
}

describe("monetary precision & lead schemas", () => {
  it("normalizes decimal money without floating-point precision loss", () => {
    expect(normalizeMonetaryAmount("500000.5")).toBe("500000.50");
    expect(normalizeMonetaryAmount(1000000)).toBe("1000000.00");
    expect(normalizeMonetaryAmount("-10")).toBeNull();
    expect(normalizeMonetaryAmount("10.123")).toBeNull();
    expect(toMinorUnits("100.50")).toBe(BigInt(10050));
  });

  it("rejects budgetMin greater than budgetMax", () => {
    const parsed = createLeadSchema.safeParse({
      contactId: CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "Retirement Planning",
      budgetMin: "500000.00",
      budgetMax: "200000.00",
    });
    expect(parsed.success).toBe(false);
  });

  it("forbids direct status or assignedUserId mutations via generic PATCH", () => {
    const parsed = updateLeadSchema.safeParse({
      title: "Updated",
      status: "converted",
    });
    expect(parsed.success).toBe(false);
  });
});

describe("lead status transition policy", () => {
  it("allows valid transitions and sets convertedAt / lostReason", () => {
    const toQualified = evaluateLeadTransition("new", "qualified");
    expect(toQualified.activityType).toBe("status_changed");

    const toConverted = evaluateLeadTransition("qualified", "converted");
    expect(toConverted.activityType).toBe("lead_converted");
    expect(toConverted.convertedAt).toBeInstanceOf(Date);

    const toLost = evaluateLeadTransition(
      "qualified",
      "lost",
      "Client postponed decision"
    );
    expect(toLost.activityType).toBe("lead_lost");

    const reopened = evaluateLeadTransition("lost", "contacted");
    expect(reopened.activityType).toBe("lead_reopened");
  });

  it("rejects invalid transitions and duplicate conversion", () => {
    expect(() => evaluateLeadTransition("new", "converted")).toThrow(
      UnprocessableEntityError
    );
    expect(() => evaluateLeadTransition("converted", "qualified")).toThrow(
      UnprocessableEntityError
    );
    expect(() => evaluateLeadTransition("converted", "converted")).toThrow(
      ConflictError
    );
    expect(() => evaluateLeadTransition("qualified", "lost", "  ")).toThrow(
      ValidationError
    );
  });
});

describe("lead service & audit hygiene", () => {
  beforeEach(() => {
    vi.spyOn(eventPublisher, "publishDomainEvent").mockResolvedValue(
      {} as never
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects creating a lead for a contact outside the organization", async () => {
    vi.spyOn(contactRepo, "findContactById").mockResolvedValueOnce(null);

    await expect(
      createLead(
        mockContext,
        { contactId: CONTACT_ID, title: "Cross-org test" },
        createMockTxDb()
      )
    ).rejects.toThrow(NotFoundError);
  });

  it("creates lead with provenance, initial activity, and audit log in transaction", async () => {
    const now = new Date();
    vi.spyOn(contactRepo, "findContactById").mockResolvedValueOnce({
      id: CONTACT_ID,
      organizationId: ORG_ID,
      firstName: "Aarav",
      lastName: null,
      email: null,
      phone: null,
      source: "manual",
      lifecycleStatus: "prospect",
      assignedUserId: null,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    });

    vi.spyOn(leadRepo, "insertLead").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "SIP Inquiry",
      description: null,
      status: "new",
      priority: "high",
      source: "website",
      assignedUserId: null,
      productInterest: "mutual_funds",
      budgetMin: "100000.00",
      budgetMax: "250000.00",
      budgetCurrency: "INR",
      budgetProvenance: "ai_extracted",
      investmentHorizon: "5+ years",
      nextFollowUpAt: null,
      convertedAt: null,
      lostReason: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const activitySpy = vi
      .spyOn(activityService, "recordLeadActivity")
      .mockResolvedValueOnce({} as never);
    const auditSpy = vi
      .spyOn(auditService, "recordAuditLog")
      .mockResolvedValueOnce(undefined);

    const lead = await createLead(
      mockContext,
      {
        contactId: CONTACT_ID,
        title: "SIP Inquiry",
        priority: "high",
        source: "website",
        productInterest: "mutual_funds",
        budgetMin: "100000",
        budgetMax: "250000",
        budgetProvenance: "ai_extracted",
        investmentHorizon: "5+ years",
      },
      createMockTxDb()
    );

    expect(lead.budgetProvenance).toBe("ai_extracted");
    expect(activitySpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        leadId: LEAD_ID,
        actorUserId: USER_ID,
        activityType: "lead_created",
      })
    );
    expect(auditSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "lead_created",
        resourceId: LEAD_ID,
      })
    );
  });

  it("prevents silently upgrading ai_extracted provenance to advisor_verified", async () => {
    const now = new Date();
    vi.spyOn(leadRepo, "findLeadById").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "SIP Inquiry",
      description: null,
      status: "new",
      priority: "medium",
      source: "manual",
      assignedUserId: null,
      productInterest: null,
      budgetMin: "100000.00",
      budgetMax: "200000.00",
      budgetCurrency: "INR",
      budgetProvenance: "ai_extracted",
      investmentHorizon: null,
      nextFollowUpAt: null,
      convertedAt: null,
      lostReason: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      updateLead(
        mockContext,
        LEAD_ID,
        { budgetProvenance: "advisor_verified" },
        createMockTxDb()
      )
    ).rejects.toThrow(UnprocessableEntityError);
  });

  it("records reassignment history and audit event", async () => {
    const now = new Date();
    const newAssignee = "00000000-0000-4000-8000-000000000077";

    vi.spyOn(leadRepo, "findLeadById").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "SIP Inquiry",
      description: null,
      status: "new",
      priority: "medium",
      source: "manual",
      assignedUserId: USER_ID,
      productInterest: null,
      budgetMin: null,
      budgetMax: null,
      budgetCurrency: "INR",
      budgetProvenance: "unverified",
      investmentHorizon: null,
      nextFollowUpAt: null,
      convertedAt: null,
      lostReason: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000088",
      organizationId: ORG_ID,
      userId: newAssignee,
      role: "agent",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    vi.spyOn(leadRepo, "updateLeadById").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "SIP Inquiry",
      description: null,
      status: "new",
      priority: "medium",
      source: "manual",
      assignedUserId: newAssignee,
      productInterest: null,
      budgetMin: null,
      budgetMax: null,
      budgetCurrency: "INR",
      budgetProvenance: "unverified",
      investmentHorizon: null,
      nextFollowUpAt: null,
      convertedAt: null,
      lostReason: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const activitySpy = vi
      .spyOn(activityService, "recordLeadActivity")
      .mockResolvedValueOnce({} as never);
    const auditSpy = vi
      .spyOn(auditService, "recordAuditLog")
      .mockResolvedValueOnce(undefined);

    const assigned = await assignLead(
      mockContext,
      LEAD_ID,
      { assignedUserId: newAssignee },
      createMockTxDb()
    );

    expect(assigned.assignedUserId).toBe(newAssignee);
    expect(activitySpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        activityType: "reassigned",
        metadata: {
          previousAssigneeId: USER_ID,
          newAssigneeId: newAssignee,
        },
      })
    );
    expect(auditSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "lead_assigned" })
    );
  });

  it("changes lead status and records convertedAt", async () => {
    const now = new Date();
    vi.spyOn(leadRepo, "findLeadById").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "SIP Inquiry",
      description: null,
      status: "qualified",
      priority: "medium",
      source: "manual",
      assignedUserId: USER_ID,
      productInterest: null,
      budgetMin: null,
      budgetMax: null,
      budgetCurrency: "INR",
      budgetProvenance: "unverified",
      investmentHorizon: null,
      nextFollowUpAt: null,
      convertedAt: null,
      lostReason: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    vi.spyOn(leadRepo, "updateLeadById").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "SIP Inquiry",
      description: null,
      status: "converted",
      priority: "medium",
      source: "manual",
      assignedUserId: USER_ID,
      productInterest: null,
      budgetMin: null,
      budgetMax: null,
      budgetCurrency: "INR",
      budgetProvenance: "unverified",
      investmentHorizon: null,
      nextFollowUpAt: null,
      convertedAt: now,
      lostReason: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    vi.spyOn(activityService, "recordLeadActivity").mockResolvedValueOnce(
      {} as never
    );
    vi.spyOn(auditService, "recordAuditLog").mockResolvedValueOnce(undefined);

    const converted = await changeLeadStatus(
      mockContext,
      LEAD_ID,
      { status: "converted" },
      createMockTxDb()
    );
    expect(converted.status).toBe("converted");
    expect(converted.convertedAt).toBeInstanceOf(Date);
  });

  it("archives lead safely without deleting activities", async () => {
    const now = new Date();
    vi.spyOn(leadRepo, "findLeadById").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "SIP Inquiry",
      description: null,
      status: "qualified",
      priority: "medium",
      source: "manual",
      assignedUserId: null,
      productInterest: null,
      budgetMin: null,
      budgetMax: null,
      budgetCurrency: "INR",
      budgetProvenance: "unverified",
      investmentHorizon: null,
      nextFollowUpAt: null,
      convertedAt: null,
      lostReason: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    vi.spyOn(leadRepo, "updateLeadById").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "SIP Inquiry",
      description: null,
      status: "qualified",
      priority: "medium",
      source: "manual",
      assignedUserId: null,
      productInterest: null,
      budgetMin: null,
      budgetMax: null,
      budgetCurrency: "INR",
      budgetProvenance: "unverified",
      investmentHorizon: null,
      nextFollowUpAt: null,
      convertedAt: null,
      lostReason: null,
      archivedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const auditSpy = vi
      .spyOn(auditService, "recordAuditLog")
      .mockResolvedValueOnce(undefined);

    const archived = await archiveLead(mockContext, LEAD_ID, createMockTxDb());
    expect(archived.archivedAt).toBeInstanceOf(Date);
    expect(auditSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "lead_archived" })
    );
  });

  it("strips sensitive keys from audit metadata", () => {
    const clean = sanitizeAuditMetadata({
      source: "website",
      apiKey: "sk-secret",
      password: "123",
      nested: { otp: "999999", panNumber: "ABCDE1234F", safeField: "ok" },
    });
    expect(clean).toEqual({
      source: "website",
      nested: { safeField: "ok" },
    });
  });
});

