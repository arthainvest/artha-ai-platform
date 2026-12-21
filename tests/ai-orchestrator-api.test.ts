import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as listAgentsRoute } from "@/app/api/organizations/[organizationId]/ai/agents/route";
import { POST as processAiRoute } from "@/app/api/organizations/[organizationId]/conversations/[conversationId]/ai/process/route";
import type { Database } from "@/db";
import * as aiContext from "@/modules/ai/ai.context";
import { processConversationWithAi } from "@/modules/ai/ai.orchestrator";
import * as aiRepo from "@/modules/ai/ai.repository";
import * as aiService from "@/modules/ai/ai.service";
import * as auditService from "@/modules/audit/audit.service";
import {
  ForbiddenError,
  UnauthenticatedError,
  UnprocessableEntityError,
} from "@/modules/authorization/authorization.errors";
import * as authService from "@/modules/authorization/authorization.service";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import * as convRepo from "@/modules/conversations/conversation.repository";
import * as handoffService from "@/modules/handoff/handoff.service";
import * as msgRepo from "@/modules/messages/message.repository";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const CONTACT_ID = "00000000-0000-4000-8000-000000000030";
const CONV_ID = "00000000-0000-4000-8000-000000000050";
const AGENT_ID = "00000000-0000-4000-8000-000000000070";

const mockAuthCtx: AuthorizedRequestContext = {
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

function createMockTxDb() {
  return {
    transaction: async <T>(fn: (tx: Database) => Promise<T>) =>
      fn({} as Database),
  } as unknown as Database;
}

describe("AI orchestrator", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects paused or closed conversations", async () => {
    const now = new Date();
    vi.spyOn(convRepo, "findConversationById").mockResolvedValueOnce({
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
      processConversationWithAi(mockAuthCtx, CONV_ID, {}, { db: createMockTxDb() })
    ).rejects.toThrow(UnprocessableEntityError);
  });

  it("deduplicates repeated idempotencyKey without calling provider", async () => {
    const now = new Date();
    vi.spyOn(msgRepo, "findMessageByExternalId").mockResolvedValueOnce({
      id: "00000000-0000-4000-8000-000000000060",
      organizationId: ORG_ID,
      conversationId: CONV_ID,
      senderType: "ai_agent",
      senderId: AGENT_ID,
      content: "Cached AI reply",
      contentType: "text",
      metadata: {},
      externalMessageId: "ai-run:req-123",
      createdAt: now,
    });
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

    const providerSpy = vi.fn();
    const res = await processConversationWithAi(
      mockAuthCtx,
      CONV_ID,
      { idempotencyKey: "req-123" },
      {
        db: createMockTxDb(),
        providerResolver: () => ({
          providerName: "anthropic",
          generateResponse: providerSpy,
        }),
      }
    );

    expect(res.deduplicated).toBe(true);
    expect(providerSpy).not.toHaveBeenCalled();
  });

  it("rechecks aiEnabled before persisting and blocks reply if paused concurrently", async () => {
    const now = new Date();
    vi.spyOn(convRepo, "findConversationById")
      .mockResolvedValueOnce({
        id: CONV_ID,
        organizationId: ORG_ID,
        contactId: CONTACT_ID,
        leadId: null,
        channel: "website",
        status: "open",
        assignedUserId: null,
        aiEnabled: true,
        startedAt: now,
        lastMessageAt: null,
        closedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .mockResolvedValueOnce({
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

    vi.spyOn(aiRepo, "resolveActiveAiAgentForChannel").mockResolvedValueOnce({
      id: AGENT_ID,
      organizationId: ORG_ID,
      name: "Artha Concierge",
      description: null,
      status: "active",
      modelProvider: "anthropic",
      modelName: "claude-sonnet-4-20250514",
      systemPrompt: "Be helpful.",
      configuration: {},
      createdAt: now,
      updatedAt: now,
    });

    vi.spyOn(aiContext, "buildAiConversationContext").mockResolvedValueOnce({
      context: {
        organization: { id: ORG_ID, name: "Artha Invest" },
        conversation: {
          id: CONV_ID,
          channel: "website",
          status: "open",
          aiEnabled: true,
          assignedUserId: null,
        },
        contact: null,
        lead: null,
        recentMessages: [],
      },
      sensitiveInputDetected: false,
      redactedCategories: [],
    });

    await expect(
      processConversationWithAi(
        mockAuthCtx,
        CONV_ID,
        {},
        {
          db: createMockTxDb(),
          providerResolver: () => ({
            providerName: "anthropic",
            generateResponse: async () => ({
              rawText: JSON.stringify({
                reply: "Hello!",
                intent: {
                  intent: "greeting",
                  confidence: 0.9,
                  explanation: "Greeting",
                  requiresHuman: false,
                  suggestedNextAction: "Continue",
                },
              }),
              model: "claude-sonnet-4-20250514",
              stopReason: "end_turn",
              usage: { inputTokens: 10, outputTokens: 10 },
            }),
          }),
        }
      )
    ).rejects.toThrow(UnprocessableEntityError);
  });

  it("persists AI reply and triggers handoff when escalation is required", async () => {
    const now = new Date();
    const openConv = {
      id: CONV_ID,
      organizationId: ORG_ID,
      contactId: CONTACT_ID,
      leadId: null,
      channel: "website" as const,
      status: "open" as const,
      assignedUserId: null,
      aiEnabled: true,
      startedAt: now,
      lastMessageAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    vi.spyOn(convRepo, "findConversationById").mockResolvedValue(openConv);
    vi.spyOn(aiRepo, "resolveActiveAiAgentForChannel").mockResolvedValueOnce({
      id: AGENT_ID,
      organizationId: ORG_ID,
      name: "Artha Concierge",
      description: null,
      status: "active",
      modelProvider: "anthropic",
      modelName: "claude-sonnet-4-20250514",
      systemPrompt: "Be helpful.",
      configuration: {},
      createdAt: now,
      updatedAt: now,
    });
    vi.spyOn(aiContext, "buildAiConversationContext").mockResolvedValueOnce({
      context: {
        organization: { id: ORG_ID, name: "Artha Invest" },
        conversation: {
          id: CONV_ID,
          channel: "website",
          status: "open",
          aiEnabled: true,
          assignedUserId: null,
        },
        contact: null,
        lead: null,
        recentMessages: [],
      },
      sensitiveInputDetected: false,
      redactedCategories: [],
    });

    vi.spyOn(msgRepo, "insertMessageIdempotent").mockResolvedValueOnce({
      created: true,
      message: {
        id: "00000000-0000-4000-8000-000000000060",
        organizationId: ORG_ID,
        conversationId: CONV_ID,
        senderType: "ai_agent",
        senderId: AGENT_ID,
        content: "I will connect you with a licensed advisor.",
        contentType: "text",
        metadata: {},
        externalMessageId: null,
        createdAt: now,
      },
    });
    vi.spyOn(convRepo, "updateConversationById").mockResolvedValueOnce(
      openConv
    );
    vi.spyOn(auditService, "recordAuditLog").mockResolvedValue(undefined);
    const handoffSpy = vi
      .spyOn(handoffService, "handoffConversation")
      .mockResolvedValueOnce({
        handedOff: true,
        conversation: {
          ...openConv,
          aiEnabled: false,
          status: "waiting_advisor",
        },
      });

    const result = await processConversationWithAi(
      mockAuthCtx,
      CONV_ID,
      {},
      {
        db: createMockTxDb(),
        providerResolver: () => ({
          providerName: "anthropic",
          generateResponse: async () => ({
            rawText: JSON.stringify({
              reply: "I will connect you with a licensed advisor.",
              intent: {
                intent: "investment_information",
                confidence: 0.9,
                explanation: "Personalized investment advice requested",
                requiresHuman: true,
                suggestedNextAction: "Escalate to advisor",
              },
              escalation: {
                shouldEscalate: true,
                reason: "Personalized investment advice requested",
                category: "investment_advice",
              },
            }),
            model: "claude-sonnet-4-20250514",
            stopReason: "end_turn",
            usage: { inputTokens: 20, outputTokens: 20 },
          }),
        }),
      }
    );

    expect(result.escalated).toBe(true);
    expect(result.aiEnabled).toBe(false);
    expect(handoffSpy).toHaveBeenCalledTimes(1);
  });
});

describe("AI API routes", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("enforces authentication and permissions on AI routes", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new UnauthenticatedError()
    );
    const unauth = await listAgentsRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/ai/agents`),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(unauth.status).toBe(401);

    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new ForbiddenError("Missing required permission: conversations:manage")
    );
    const forbid = await processAiRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}/ai/process`,
        { method: "POST" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(forbid.status).toBe(403);
  });

  it("returns SafeAiAgent list and processes AI route cleanly", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValue(
      mockAuthCtx
    );
    vi.spyOn(aiService, "listOrganizationAiAgents").mockResolvedValueOnce([
      {
        id: AGENT_ID,
        organizationId: ORG_ID,
        name: "Artha Concierge",
        description: null,
        status: "active",
        modelProvider: "anthropic",
        modelName: "claude-sonnet-4-20250514",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const agentsRes = await listAgentsRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/ai/agents`),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(agentsRes.status).toBe(200);
    const agentsBody = (await agentsRes.json()) as {
      agents: Array<Record<string, unknown>>;
    };
    expect(agentsBody.agents[0]).not.toHaveProperty("systemPrompt");

    vi.spyOn(aiService, "runConversationAi").mockResolvedValueOnce({
      deduplicated: false,
      conversationId: CONV_ID,
      agentId: AGENT_ID,
      message: null,
      intent: null,
      extractedLead: null,
      tools: [],
      escalated: false,
      escalationReason: null,
      aiEnabled: true,
    });

    const procRes = await processAiRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}/ai/process`,
        { method: "POST", body: JSON.stringify({ idempotencyKey: "k-1" }) }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(procRes.status).toBe(200);
  });
});

