import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";
import * as auditService from "@/modules/audit/audit.service";
import * as eventPublisher from "@/modules/events/event.publisher";
import {
  ForbiddenError,
  UnprocessableEntityError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import {
  getChannelAdapter,
  listChannelCapabilities,
} from "@/modules/channels/channel.registry";
import * as convRepo from "@/modules/conversations/conversation.repository";
import * as msgRepo from "@/modules/messages/message.repository";
import { sendAdvisorMessageSchema } from "@/modules/messages/message.schemas";
import {
  appendAiAgentMessageInternal,
  appendCustomerMessageInternal,
  sendAdvisorMessage,
} from "@/modules/messages/message.service";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const CONTACT_ID = "00000000-0000-4000-8000-000000000030";
const OTHER_CONTACT_ID = "00000000-0000-4000-8000-000000000031";
const CONV_ID = "00000000-0000-4000-8000-000000000050";
const MSG_ID = "00000000-0000-4000-8000-000000000060";
const AGENT_ID = "00000000-0000-4000-8000-000000000070";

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
    role: "agent",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  role: "agent",
};

function createMockTxDb() {
  return {
    transaction: async <T>(fn: (tx: Database) => Promise<T>) =>
      fn({} as Database),
  } as unknown as Database;
}

describe("message sender validation & channel adapters", () => {
  beforeEach(() => {
    vi.spyOn(eventPublisher, "publishDomainEvent").mockResolvedValue(
      {} as never
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects client-supplied senderType or senderId impersonation", () => {
    expect(
      sendAdvisorMessageSchema.safeParse({
        content: "Hello",
        senderType: "system",
      }).success
    ).toBe(false);

    expect(
      sendAdvisorMessageSchema.safeParse({
        content: "Hello",
        senderType: "ai_agent",
        senderId: AGENT_ID,
      }).success
    ).toBe(false);
  });

  it("sends advisor message, updates lastMessageAt, and handles duplicate externalMessageId", async () => {
    const now = new Date();
    vi.spyOn(convRepo, "findConversationById").mockResolvedValue({
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website",
      status: "open",
      assignedUserId: USER_ID,
      aiEnabled: false,
      startedAt: now,
      lastMessageAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const msgRecord = {
      id: MSG_ID,
      organizationId: ORG_ID,
      conversationId: CONV_ID,
      senderType: "user" as const,
      senderId: USER_ID,
      content: "Hello, how can I help?",
      contentType: "text" as const,
      metadata: {},
      externalMessageId: "ext-msg-1",
      createdAt: now,
    };

    vi.spyOn(msgRepo, "insertMessageIdempotent")
      .mockResolvedValueOnce({ message: msgRecord, created: true })
      .mockResolvedValueOnce({ message: msgRecord, created: false });

    const updateConvSpy = vi
      .spyOn(convRepo, "updateConversationById")
      .mockResolvedValueOnce({} as never);
    const auditSpy = vi
      .spyOn(auditService, "recordAuditLog")
      .mockResolvedValueOnce(undefined);

    const first = await sendAdvisorMessage(
      mockContext,
      CONV_ID,
      { content: "Hello, how can I help?", externalMessageId: "ext-msg-1" },
      createMockTxDb()
    );
    expect(first.created).toBe(true);
    expect(first.message.senderId).toBe(USER_ID);
    expect(updateConvSpy).toHaveBeenCalledTimes(1);
    expect(auditSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "message_sent",
        resourceId: MSG_ID,
      })
    );

    const duplicate = await sendAdvisorMessage(
      mockContext,
      CONV_ID,
      { content: "Hello, how can I help?", externalMessageId: "ext-msg-1" },
      createMockTxDb()
    );
    expect(duplicate.created).toBe(false);
    expect(updateConvSpy).toHaveBeenCalledTimes(1);
  });

  it("rejects internal customer message with mismatched contactId and AI message when paused", async () => {
    const now = new Date();
    vi.spyOn(convRepo, "findConversationById").mockResolvedValue({
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website",
      status: "open",
      assignedUserId: null,
      aiEnabled: false,
      startedAt: now,
      lastMessageAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      appendCustomerMessageInternal(
        {
          organizationId: ORG_ID,
          conversationId: CONV_ID,
          contactId: OTHER_CONTACT_ID,
          content: "Spoofed customer",
        },
        createMockTxDb()
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      appendAiAgentMessageInternal(
        {
          organizationId: ORG_ID,
          conversationId: CONV_ID,
          aiAgentId: AGENT_ID,
          content: "AI reply while paused",
        },
        createMockTxDb()
      )
    ).rejects.toThrow(UnprocessableEntityError);
  });

  it("normalizes website inbound messages and rejects unimplemented channels", () => {
    const website = getChannelAdapter("website");
    expect(website.isImplemented).toBe(true);
    const normalized = website.normalizeInbound({
      content: "  Hi there  ",
      externalMessageId: "web-123",
    });
    expect(normalized.channel).toBe("website");
    expect(normalized.content).toBe("Hi there");

    const whatsapp = getChannelAdapter("whatsapp");
    expect(whatsapp.isImplemented).toBe(false);
    expect(() => whatsapp.normalizeInbound({})).toThrow(
      UnprocessableEntityError
    );

    const capabilities = listChannelCapabilities();
    expect(capabilities.find((c) => c.channel === "website")?.isImplemented).toBe(
      true
    );
    expect(capabilities.find((c) => c.channel === "whatsapp")?.isImplemented).toBe(
      false
    );
  });
});

