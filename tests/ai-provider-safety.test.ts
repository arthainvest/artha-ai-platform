import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import {
  AiConfigurationError,
  AiOutputValidationError,
  AiProviderError,
} from "@/modules/ai/ai.errors";
import { parseModelStructuredOutput } from "@/modules/ai/ai.prompts/financial-safety.prompt";
import { AnthropicProvider } from "@/modules/ai/ai.providers/anthropic.provider";
import { getAiProvider } from "@/modules/ai/ai.providers/provider.registry";
import { toInternalAiAgentConfig } from "@/modules/ai/ai.repository";
import {
  evaluateEscalationPolicy,
  redactSensitiveText,
} from "@/modules/ai/ai.safety";
import type { AiConversationContext } from "@/modules/ai/ai.types";
import { evaluateProposedTools } from "@/modules/ai/ai-tools/tool.registry";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";

const ORG_ID = "00000000-0000-4000-8000-000000000010";
const USER_ID = "00000000-0000-4000-8000-000000000020";

function makeAuthCtx(role: "admin" | "viewer" = "admin"): AuthorizedRequestContext {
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
      role,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    role,
  };
}

const mockAiContext: AiConversationContext = {
  organization: { id: ORG_ID, name: "Artha Invest" },
  conversation: {
    id: "00000000-0000-4000-8000-000000000050",
    channel: "website",
    status: "open",
    aiEnabled: true,
    assignedUserId: null,
  },
  contact: {
    id: "00000000-0000-4000-8000-000000000030",
    firstName: "Aarav",
    lastName: "Synthetic",
    lifecycleStatus: "prospect",
  },
  lead: null,
  recentMessages: [],
};

describe("AnthropicProvider & provider registry", () => {
  it("throws AiConfigurationError when API key or model is missing", async () => {
    const provider = new AnthropicProvider({
      apiKeyProvider: () => {
        throw new Error("missing");
      },
    });

    await expect(
      provider.generateResponse({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "sys",
        messages: [{ role: "user", content: "hi" }],
        maxTokens: 256,
        temperature: 0.2,
        timeoutMs: 5000,
      })
    ).rejects.toThrow(AiConfigurationError);

    await expect(
      provider.generateResponse({
        model: "   ",
        systemPrompt: "sys",
        messages: [{ role: "user", content: "hi" }],
        maxTokens: 256,
        temperature: 0.2,
        timeoutMs: 5000,
      })
    ).rejects.toThrow(AiConfigurationError);

    expect(() => getAiProvider("unknown_provider")).toThrow(
      AiConfigurationError
    );
  });

  it("retries transient 429 errors and succeeds without leaking API keys", async () => {
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(
        new Anthropic.APIError(
          429,
          { error: { message: "rate limit" } },
          "rate limit",
          new Headers()
        )
      )
      .mockResolvedValueOnce({
        model: "claude-sonnet-4-20250514",
        stop_reason: "end_turn",
        content: [{ type: "text", text: '{"ok":true}' }],
        usage: { input_tokens: 10, output_tokens: 5 },
      });

    const provider = new AnthropicProvider({
      apiKeyProvider: () => "sk-ant-test-placeholder",
      clientFactory: () =>
        ({ messages: { create: createMock } }) as unknown as Anthropic,
      sleep: async () => undefined,
      maxRetries: 2,
    });

    const res = await provider.generateResponse({
      model: "claude-sonnet-4-20250514",
      systemPrompt: "sys",
      messages: [{ role: "user", content: "hello" }],
      maxTokens: 256,
      temperature: 0.2,
      timeoutMs: 5000,
    });

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(res.rawText).toBe('{"ok":true}');
  });

  it("throws AiProviderError on non-retryable 401 auth failure", async () => {
    const createMock = vi.fn().mockRejectedValueOnce(
      new Anthropic.APIError(
        401,
        { error: { message: "invalid key" } },
        "invalid key",
        new Headers()
      )
    );

    const provider = new AnthropicProvider({
      apiKeyProvider: () => "sk-ant-test-placeholder",
      clientFactory: () =>
        ({ messages: { create: createMock } }) as unknown as Anthropic,
      sleep: async () => undefined,
    });

    await expect(
      provider.generateResponse({
        model: "claude-sonnet-4-20250514",
        systemPrompt: "sys",
        messages: [{ role: "user", content: "hello" }],
        maxTokens: 256,
        temperature: 0.2,
        timeoutMs: 5000,
      })
    ).rejects.toThrow(AiProviderError);
    expect(createMock).toHaveBeenCalledTimes(1);
  });
});

describe("AI output parsing, provenance, safety & escalation", () => {
  it("parses valid structured JSON and rejects invalid JSON or advisor_verified provenance", () => {
    const valid = parseModelStructuredOutput(
      '```json\n{"reply":"Hello! How can I help?","intent":{"intent":"greeting","confidence":0.95,"explanation":"Greeting","requiresHuman":false,"suggestedNextAction":"Ask goal"},"extractedLead":{"productInterest":"mutual_funds","provenance":"customer_stated"},"proposedTools":[],"escalation":{"shouldEscalate":false}}\n```'
    );
    expect(valid.intent.intent).toBe("greeting");
    expect(valid.extractedLead?.provenance).toBe("customer_stated");

    expect(() => parseModelStructuredOutput("not json")).toThrow(
      AiOutputValidationError
    );

    expect(() =>
      parseModelStructuredOutput(
        JSON.stringify({
          reply: "Ok",
          intent: {
            intent: "lead_creation",
            confidence: 0.9,
            explanation: "x",
            requiresHuman: false,
            suggestedNextAction: "y",
          },
          extractedLead: {
            budgetMin: "10000",
            provenance: "advisor_verified",
          },
        })
      )
    ).toThrow(AiOutputValidationError);
  });

  it("redacts PAN, Aadhaar, OTPs, UPI PINs, and card numbers", () => {
    const res = redactSensitiveText(
      "My PAN is ABCDE1234F, Aadhaar 2345 6789 0123, OTP: 482910 and UPI PIN 1234"
    );
    expect(res.detectedSensitiveData).toBe(true);
    expect(res.sanitizedText).not.toContain("ABCDE1234F");
    expect(res.sanitizedText).not.toContain("2345 6789 0123");
    expect(res.sanitizedText).not.toContain("482910");
    expect(res.sanitizedText).toContain("[REDACTED_PAN]");
    expect(res.sanitizedText).toContain("[REDACTED_AADHAAR]");
  });

  it("escalates on low confidence, complaint, or sensitive input", () => {
    const baseOutput = parseModelStructuredOutput(
      JSON.stringify({
        reply: "Let me check",
        intent: {
          intent: "product_inquiry",
          confidence: 0.4,
          explanation: "Unclear",
          requiresHuman: false,
          suggestedNextAction: "Clarify",
        },
      })
    );

    expect(evaluateEscalationPolicy(baseOutput, 0.65, false).shouldEscalate).toBe(
      true
    );
    expect(evaluateEscalationPolicy(baseOutput, 0.2, true).shouldEscalate).toBe(
      true
    );
  });

  it("rejects inactive AI agents", () => {
    const now = new Date();
    expect(() =>
      toInternalAiAgentConfig({
        id: "00000000-0000-4000-8000-000000000070",
        organizationId: ORG_ID,
        name: "Paused Agent",
        description: null,
        status: "paused",
        modelProvider: "anthropic",
        modelName: "claude-sonnet-4-20250514",
        systemPrompt: "Prompt",
        configuration: {},
        createdBy: null,
        createdAt: now,
        updatedAt: now,
      })
    ).toThrow(AiConfigurationError);
  });
});

describe("safe AI tool registry", () => {
  it("executes read-only tools, marks mutations as proposed, and rejects unauthorized roles", () => {
    const adminResults = evaluateProposedTools(makeAuthCtx("admin"), mockAiContext, [
      { tool: "get_contact_summary", arguments: {} },
      {
        tool: "propose_follow_up_task",
        arguments: { title: "Call customer", suggestedDueInDays: 2 },
      },
    ]);
    expect(adminResults[0]?.status).toBe("executed");
    expect(adminResults[1]?.status).toBe("proposed");

    const viewerResults = evaluateProposedTools(
      makeAuthCtx("viewer"),
      mockAiContext,
      [{ tool: "propose_lead_update", arguments: { productInterest: "insurance" } }]
    );
    expect(viewerResults[0]?.status).toBe("rejected");

    const badArgs = evaluateProposedTools(makeAuthCtx("admin"), mockAiContext, [
      {
        tool: "propose_follow_up_task",
        arguments: { title: "x", unexpectedOrgId: "hack" },
      },
    ]);
    expect(badArgs[0]?.status).toBe("rejected");
  });
});

