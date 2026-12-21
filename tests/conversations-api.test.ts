import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as pauseAiRoute } from "@/app/api/organizations/[organizationId]/conversations/[conversationId]/ai/pause/route";
import { POST as resumeAiRoute } from "@/app/api/organizations/[organizationId]/conversations/[conversationId]/ai/resume/route";
import { POST as assignConvRoute } from "@/app/api/organizations/[organizationId]/conversations/[conversationId]/assign/route";
import { POST as handoffRoute } from "@/app/api/organizations/[organizationId]/conversations/[conversationId]/handoff/route";
import {
  GET as listMsgsRoute,
  POST as sendMsgRoute,
} from "@/app/api/organizations/[organizationId]/conversations/[conversationId]/messages/route";
import {
  GET as getConvRoute,
  PATCH as patchConvRoute,
} from "@/app/api/organizations/[organizationId]/conversations/[conversationId]/route";
import {
  GET as listConvsRoute,
  POST as createConvRoute,
} from "@/app/api/organizations/[organizationId]/conversations/route";
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "@/modules/authorization/authorization.errors";
import * as authService from "@/modules/authorization/authorization.service";
import * as convService from "@/modules/conversations/conversation.service";
import * as handoffService from "@/modules/handoff/handoff.service";
import * as msgService from "@/modules/messages/message.service";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";
const CONTACT_ID = "00000000-0000-4000-8000-000000000030";
const CONV_ID = "00000000-0000-4000-8000-000000000050";

const mockAuthCtx = {
  user: {
    id: USER_ID,
    email: "advisor@example.com",
    fullName: "Advisor",
    status: "active" as const,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  organization: {
    id: ORG_ID,
    name: "Artha Org",
    slug: "artha-org",
    status: "active" as const,
    settings: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  membership: {
    id: "00000000-0000-4000-8000-000000000099",
    organizationId: ORG_ID,
    userId: USER_ID,
    role: "admin" as const,
    status: "active" as const,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  role: "admin" as const,
};

const mockConv = {
  id: CONV_ID,
  organizationId: ORG_ID,
  contactId: CONTACT_ID,
  leadId: null,
  channel: "website" as const,
  status: "open" as const,
  assignedUserId: null,
  aiEnabled: true,
  startedAt: new Date(),
  lastMessageAt: null,
  closedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("Conversation & Handoff API routes", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 401 when unauthenticated and 403 when unauthorized", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new UnauthenticatedError()
    );
    const unauthRes = await listConvsRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/conversations`),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(unauthRes.status).toBe(401);

    vi.spyOn(authService, "authorizeOrganizationRequest").mockRejectedValueOnce(
      new ForbiddenError("Missing required permission: conversations:assign")
    );
    const forbidRes = await assignConvRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}/assign`,
        {
          method: "POST",
          body: JSON.stringify({ assignedUserId: USER_ID }),
        }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(forbidRes.status).toBe(403);
  });

  it("returns 404 for foreign-tenant conversation and 400 for malformed JSON", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValue(
      mockAuthCtx
    );
    vi.spyOn(convService, "getConversationById").mockRejectedValueOnce(
      new NotFoundError("Conversation not found")
    );

    const notFoundRes = await getConvRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}`
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(notFoundRes.status).toBe(404);

    const badJsonRes = await patchConvRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}`,
        { method: "PATCH", body: "{bad-json" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(badJsonRes.status).toBe(400);
  });

  it("handles POST conversation (201), messages GET/POST, handoff, and AI pause/resume", async () => {
    vi.spyOn(authService, "authorizeOrganizationRequest").mockResolvedValue(
      mockAuthCtx
    );
    vi.spyOn(convService, "createConversation").mockResolvedValueOnce(mockConv);

    const createRes = await createConvRoute(
      new Request(`http://localhost/api/organizations/${ORG_ID}/conversations`, {
        method: "POST",
        body: JSON.stringify({ contactId: CONTACT_ID }),
      }),
      { params: Promise.resolve({ organizationId: ORG_ID }) }
    );
    expect(createRes.status).toBe(201);

    vi.spyOn(msgService, "listConversationMessages").mockResolvedValueOnce({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
    const listMsgRes = await listMsgsRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}/messages`
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(listMsgRes.status).toBe(200);

    vi.spyOn(msgService, "sendAdvisorMessage").mockResolvedValueOnce({
      created: true,
      message: {
        id: "00000000-0000-4000-8000-000000000060",
        organizationId: ORG_ID,
        conversationId: CONV_ID,
        senderType: "user",
        senderId: USER_ID,
        content: "Advisor reply",
        contentType: "text",
        metadata: {},
        externalMessageId: null,
        createdAt: new Date(),
      },
    });
    const sendMsgRes = await sendMsgRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}/messages`,
        { method: "POST", body: JSON.stringify({ content: "Advisor reply" }) }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(sendMsgRes.status).toBe(201);

    vi.spyOn(handoffService, "handoffConversation").mockResolvedValueOnce({
      conversation: { ...mockConv, aiEnabled: false, status: "waiting_advisor" },
      handedOff: true,
    });
    const handoffRes = await handoffRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}/handoff`,
        { method: "POST", body: JSON.stringify({ reason: "Needs advisor" }) }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(handoffRes.status).toBe(200);

    vi.spyOn(handoffService, "pauseConversationAi").mockResolvedValueOnce({
      conversation: { ...mockConv, aiEnabled: false },
      changed: true,
    });
    const pauseRes = await pauseAiRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}/ai/pause`,
        { method: "POST" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(pauseRes.status).toBe(200);

    vi.spyOn(handoffService, "resumeConversationAi").mockResolvedValueOnce({
      conversation: { ...mockConv, aiEnabled: true },
      changed: true,
    });
    const resumeRes = await resumeAiRoute(
      new Request(
        `http://localhost/api/organizations/${ORG_ID}/conversations/${CONV_ID}/ai/resume`,
        { method: "POST" }
      ),
      { params: Promise.resolve({ organizationId: ORG_ID, conversationId: CONV_ID }) }
    );
    expect(resumeRes.status).toBe(200);
  });
});

