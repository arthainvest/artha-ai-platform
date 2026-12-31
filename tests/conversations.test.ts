import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import * as auditService from "@/modules/audit/audit.service";
import * as eventPublisher from "@/modules/events/event.publisher";
import {
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import * as contactRepo from "@/modules/contacts/contact.repository";
import * as convRepo from "@/modules/conversations/conversation.repository";
import { updateConversationSchema } from "@/modules/conversations/conversation.schemas";
import {
  assignConversation,
  createConversation,
} from "@/modules/conversations/conversation.service";
import { evaluateConversationTransition } from "@/modules/conversations/conversation.transitions";
import {
  handoffConversation,
  pauseConversationAi,
  resumeConversationAi,
} from "@/modules/handoff/handoff.service";
import * as leadRepo from "@/modules/leads/lead.repository";
import * as messageService from "@/modules/messages/message.service";
import * as orgRepo from "@/modules/organizations/organization.repository";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const OTHER_USER_ID = "00000000-0000-4000-8000-000000000021";
const CONTACT_ID = "00000000-0000-4000-8000-000000000030";
const OTHER_CONTACT_ID = "00000000-0000-4000-8000-000000000031";
const LEAD_ID = "00000000-0000-4000-8000-000000000040";
const CONV_ID = "00000000-0000-4000-8000-000000000050";

function makeContext(role: "admin" | "agent" = "admin"): AuthorizedRequestContext {
  return {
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
      role,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    role,
  };
}

function createMockTxDb() {
  return {
    transaction: async <T>(fn: (tx: Database) => Promise<T>) =>
      fn({} as Database),
  } as unknown as Database;
}

describe("conversation lifecycle transitions & schema", () => {
  it("sets closedAt on close and clears closedAt on reopen", () => {
    const closeDecision = evaluateConversationTransition("open", "closed");
    expect(closeDecision.closedAt).toBeInstanceOf(Date);
    expect(closeDecision.auditAction).toBe("conversation_closed");

    const reopenDecision = evaluateConversationTransition("closed", "open");
    expect(reopenDecision.closedAt).toBeNull();
    expect(reopenDecision.auditAction).toBe("conversation_reopened");
  });

  it("rejects invalid transitions and immutable PATCH fields", () => {
    expect(() => evaluateConversationTransition("closed", "resolved")).toThrow(
      UnprocessableEntityError
    );
    expect(() => evaluateConversationTransition("open", "open")).toThrow(
      UnprocessableEntityError
    );

    const parsed = updateConversationSchema.safeParse({
      status: "waiting_customer",
      aiEnabled: false,
    });
    expect(parsed.success).toBe(false);
  });
});

describe("conversation creation, assignment, handoff & AI controls", () => {
  beforeEach(() => {
    vi.spyOn(eventPublisher, "publishDomainEvent").mockResolvedValue(
      {} as never
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects creating conversation for cross-org contact or mismatched lead", async () => {
    vi.spyOn(contactRepo, "findContactById").mockResolvedValueOnce(null);

    await expect(
      createConversation(
        makeContext(),
        { contactId: CONTACT_ID },
        createMockTxDb()
      )
    ).rejects.toThrow(NotFoundError);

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
    vi.spyOn(leadRepo, "findLeadById").mockResolvedValueOnce({
      id: LEAD_ID,
      organizationId: ORG_ID,
      contactId: OTHER_CONTACT_ID,
      professionalId: null,
      enquiryCategory: null,
      title: "Other Contact Lead",
      description: null,
      status: "new",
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

    await expect(
      createConversation(
        makeContext(),
        { contactId: CONTACT_ID, leadId: LEAD_ID },
        createMockTxDb()
      )
    ).rejects.toThrow(UnprocessableEntityError);
  });

  it("blocks agent from assigning conversation to another user on creation", async () => {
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

    await expect(
      createConversation(
        makeContext("agent"),
        { contactId: CONTACT_ID, assignedUserId: OTHER_USER_ID },
        createMockTxDb()
      )
    ).rejects.toThrow(ForbiddenError);
  });

  it("performs human handoff, disables AI, and avoids duplicate handoff events", async () => {
    const now = new Date();
    vi.spyOn(convRepo, "findConversationById").mockResolvedValueOnce({
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website",
      status: "open",
      assignedUserId: null,
      aiEnabled: true,
      startedAt: now,
      lastMessageAt: now,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000088",
      organizationId: ORG_ID,
      userId: OTHER_USER_ID,
      role: "agent",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(convRepo, "updateConversationById").mockResolvedValueOnce({
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website",
      status: "waiting_advisor",
      assignedUserId: OTHER_USER_ID,
      aiEnabled: false,
      startedAt: now,
      lastMessageAt: now,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(messageService, "appendSystemMessageInternal").mockResolvedValueOnce(
      {} as never
    );
    const auditSpy = vi
      .spyOn(auditService, "recordAuditLog")
      .mockResolvedValueOnce(undefined);

    const res1 = await handoffConversation(
      makeContext("admin"),
      CONV_ID,
      { assignedUserId: OTHER_USER_ID, reason: "Customer asked for advisor" },
      createMockTxDb()
    );
    expect(res1.handedOff).toBe(true);
    expect(res1.conversation.aiEnabled).toBe(false);
    expect(res1.conversation.status).toBe("waiting_advisor");
    expect(auditSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "human_handoff" })
    );

    // Duplicate handoff should be idempotent
    vi.spyOn(convRepo, "findConversationById").mockResolvedValueOnce({
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website",
      status: "waiting_advisor",
      assignedUserId: OTHER_USER_ID,
      aiEnabled: false,
      startedAt: now,
      lastMessageAt: now,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000088",
      organizationId: ORG_ID,
      userId: OTHER_USER_ID,
      role: "agent",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    const res2 = await handoffConversation(
      makeContext("admin"),
      CONV_ID,
      { assignedUserId: OTHER_USER_ID, reason: "Customer asked for advisor" },
      createMockTxDb()
    );
    expect(res2.handedOff).toBe(false);
  });

  it("rejects resuming AI on closed conversations and pauses active AI", async () => {
    const now = new Date();
    vi.spyOn(convRepo, "findConversationById").mockResolvedValueOnce({
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website",
      status: "closed",
      assignedUserId: null,
      aiEnabled: false,
      startedAt: now,
      lastMessageAt: now,
      closedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      resumeConversationAi(makeContext(), CONV_ID, {}, createMockTxDb())
    ).rejects.toThrow(UnprocessableEntityError);

    vi.spyOn(convRepo, "findConversationById").mockResolvedValueOnce({
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website",
      status: "open",
      assignedUserId: null,
      aiEnabled: true,
      startedAt: now,
      lastMessageAt: now,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(convRepo, "updateConversationById").mockResolvedValueOnce({
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website",
      status: "open",
      assignedUserId: null,
      aiEnabled: false,
      startedAt: now,
      lastMessageAt: now,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(messageService, "appendSystemMessageInternal").mockResolvedValueOnce(
      {} as never
    );
    vi.spyOn(auditService, "recordAuditLog").mockResolvedValueOnce(undefined);

    const paused = await pauseConversationAi(
      makeContext(),
      CONV_ID,
      { reason: "Manual review" },
      createMockTxDb()
    );
    expect(paused.changed).toBe(true);
    expect(paused.conversation.aiEnabled).toBe(false);
  });

  it("rejects assigning conversation to suspended/non-member user", async () => {
    const now = new Date();
    vi.spyOn(convRepo, "findConversationById").mockResolvedValueOnce({
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website",
      status: "open",
      assignedUserId: null,
      aiEnabled: true,
      startedAt: now,
      lastMessageAt: now,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(orgRepo, "findOrganizationMembership").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000088",
      organizationId: ORG_ID,
      userId: OTHER_USER_ID,
      role: "agent",
      status: "suspended",
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      assignConversation(
        makeContext("admin"),
        CONV_ID,
        { assignedUserId: OTHER_USER_ID },
        createMockTxDb()
      )
    ).rejects.toThrow(/active member/);
  });
});

