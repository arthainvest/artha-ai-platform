import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import {
  findConversationById,
  updateConversationById,
} from "@/modules/conversations/conversation.repository";
import { conversationIdParamSchema } from "@/modules/conversations/conversation.schemas";
import { handoffConversation } from "@/modules/handoff/handoff.service";
import {
  findMessageByExternalId,
  insertMessageIdempotent,
} from "@/modules/messages/message.repository";
import type { SafeMessage } from "@/modules/messages/message.schemas";
import { toSafeMessage } from "@/modules/messages/message.service";
import {
  evaluateToolResultList,
  type EvaluatedToolResult,
} from "./ai-tools/tool.adapter";
import { buildAiConversationContext } from "./ai.context";
import {
  buildFinancialSafetySystemPrompt,
  parseModelStructuredOutput,
  PROMPT_TEMPLATE_VERSION,
} from "./ai.prompts/financial-safety.prompt";
import type { AiProvider } from "./ai.providers/ai-provider.interface";
import { getAiProvider } from "./ai.providers/provider.registry";
import { resolveActiveAiAgentForChannel } from "./ai.repository";
import { evaluateEscalationPolicy, redactSensitiveText } from "./ai.safety";
import {
  agentConfigurationSchema,
  type IntentClassification,
  type LeadExtractionProposal,
  processConversationAiRequestSchema,
} from "./ai.schemas";
import type { AiContextMessage } from "./ai.types";

export interface ProcessConversationAiResult {
  deduplicated: boolean;
  conversationId: string;
  agentId: string | null;
  message: SafeMessage | null;
  intent: IntentClassification | null;
  extractedLead: LeadExtractionProposal | null;
  tools: EvaluatedToolResult[];
  escalated: boolean;
  escalationReason: string | null;
  aiEnabled: boolean;
}

export interface OrchestratorDeps {
  db?: Database;
  providerResolver?: (providerName: string) => AiProvider;
}

function buildProviderMessages(
  recentMessages: readonly AiContextMessage[]
): Array<{ role: "user" | "assistant"; content: string }> {
  const mapped: Array<{ role: "user" | "assistant"; content: string }> = [];

  for (const msg of recentMessages) {
    if (msg.senderType === "system") {
      continue;
    }
    const role: "user" | "assistant" =
      msg.senderType === "contact" ? "user" : "assistant";
    const last = mapped[mapped.length - 1];
    if (last && last.role === role) {
      last.content = `${last.content}\n${msg.content}`;
    } else {
      mapped.push({ role, content: msg.content });
    }
  }

  if (mapped.length === 0 || mapped[0]?.role !== "user") {
    mapped.unshift({
      role: "user",
      content:
        "Please assist with this conversation based on the provided context.",
    });
  }

  return mapped;
}

export async function processConversationWithAi(
  authContext: AuthorizedRequestContext,
  rawConversationId: string,
  rawRequest: unknown = {},
  deps: OrchestratorDeps = {}
): Promise<ProcessConversationAiResult> {
  const db = deps.db ?? getDb();
  const providerResolver = deps.providerResolver ?? getAiProvider;

  const parsedConvId = conversationIdParamSchema.safeParse(rawConversationId);
  if (!parsedConvId.success) {
    throw new ValidationError("Invalid conversation ID format");
  }

  const parsedReq = processConversationAiRequestSchema.safeParse(
    rawRequest ?? {}
  );
  if (!parsedReq.success) {
    throw new ValidationError(
      parsedReq.error.issues.map((i) => i.message).join("; ")
    );
  }

  const organizationId = authContext.organization.id;
  const conversationId = parsedConvId.data;
  const { idempotencyKey, autoPersistReply } = parsedReq.data;
  const externalRunId = idempotencyKey ? `ai-run:${idempotencyKey}` : null;

  if (externalRunId) {
    const existingMsg = await findMessageByExternalId(
      db,
      organizationId,
      externalRunId
    );
    if (existingMsg) {
      const conv = await findConversationById(
        db,
        organizationId,
        conversationId
      );
      return {
        deduplicated: true,
        conversationId,
        agentId: existingMsg.senderId,
        message: toSafeMessage(existingMsg),
        intent: null,
        extractedLead: null,
        tools: [],
        escalated: false,
        escalationReason: null,
        aiEnabled: conv?.aiEnabled ?? false,
      };
    }
  }

  const conversation = await findConversationById(
    db,
    organizationId,
    conversationId
  );
  if (!conversation) {
    throw new NotFoundError("Conversation not found");
  }

  if (
    conversation.status === "closed" ||
    conversation.status === "resolved"
  ) {
    throw new UnprocessableEntityError(
      `Cannot run AI on a "${conversation.status}" conversation`
    );
  }

  if (!conversation.aiEnabled) {
    throw new UnprocessableEntityError(
      "AI is currently paused or handed off for this conversation"
    );
  }

  const agent = await resolveActiveAiAgentForChannel(
    db,
    organizationId,
    conversation.channel
  );

  const env = getEnv();
  const parsedAgentConfig = agentConfigurationSchema.parse(agent.configuration);
  const messageLimit =
    parsedAgentConfig.contextMessageLimit ?? env.AI_CONTEXT_MESSAGE_LIMIT;
  const confidenceThreshold =
    parsedAgentConfig.confidenceThreshold ?? env.AI_CONFIDENCE_THRESHOLD;

  const builtContext = await buildAiConversationContext(
    db,
    organizationId,
    conversationId,
    messageLimit
  );

  const systemPrompt = buildFinancialSafetySystemPrompt(
    agent,
    builtContext.context
  );
  const providerMessages = buildProviderMessages(
    builtContext.context.recentMessages
  );

  const provider = providerResolver(agent.modelProvider);
  const providerResponse = await provider.generateResponse({
    model: agent.modelName,
    systemPrompt,
    messages: providerMessages,
    maxTokens: parsedAgentConfig.maxTokens,
    temperature: parsedAgentConfig.temperature,
    timeoutMs: env.ANTHROPIC_TIMEOUT_MS,
  });

  const modelOutput = parseModelStructuredOutput(providerResponse.rawText);
  const replyRedaction = redactSensitiveText(modelOutput.reply);
  const safeReply = replyRedaction.sanitizedText;

  const escalation = evaluateEscalationPolicy(
    modelOutput,
    confidenceThreshold,
    builtContext.sensitiveInputDetected
  );

  const evaluatedTools = evaluateToolResultList(
    authContext,
    builtContext.context,
    modelOutput.proposedTools
  );

  // Recheck AI state and conversation status immediately before persisting
  const persisted = await db.transaction(async (tx) => {
    const latestConv = await findConversationById(
      tx,
      organizationId,
      conversationId
    );
    if (
      !latestConv ||
      latestConv.status === "closed" ||
      latestConv.status === "resolved" ||
      !latestConv.aiEnabled
    ) {
      throw new UnprocessableEntityError(
        "Conversation was closed or AI was paused before response could be persisted"
      );
    }

    let savedMessage: SafeMessage | null = null;
    if (autoPersistReply) {
      const { message, created } = await insertMessageIdempotent(tx, {
        organizationId,
        conversationId,
        senderType: "ai_agent",
        senderId: agent.id,
        content: safeReply,
        contentType: "text",
        metadata: {
          promptVersion: PROMPT_TEMPLATE_VERSION,
          intent: modelOutput.intent,
          extractedLead: modelOutput.extractedLead ?? null,
          model: providerResponse.model,
        },
        externalMessageId: externalRunId,
        createdAt: new Date(),
      });

      if (created) {
        await updateConversationById(tx, organizationId, conversationId, {
          lastMessageAt: message.createdAt,
        });
      }
      savedMessage = toSafeMessage(message);
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: authContext.user.id,
      action: "ai_processed",
      resourceType: "conversation",
      resourceId: conversationId,
      metadata: {
        agentId: agent.id,
        intent: modelOutput.intent.intent,
        confidence: modelOutput.intent.confidence,
        escalated: escalation.shouldEscalate,
        sensitiveDataRedacted: builtContext.sensitiveInputDetected,
        inputTokens: providerResponse.usage.inputTokens,
        outputTokens: providerResponse.usage.outputTokens,
      },
    });

    const hasProposals = evaluatedTools.some((t) => t.status === "proposed");
    if (hasProposals) {
      await recordAuditLog(tx, {
        organizationId,
        actorUserId: authContext.user.id,
        action: "ai_tool_proposed",
        resourceType: "conversation",
        resourceId: conversationId,
        metadata: {
          tools: evaluatedTools
            .filter((t) => t.status === "proposed")
            .map((t) => t.tool),
        },
      });
    }

    return savedMessage;
  });

  let finalAiEnabled = true;
  if (escalation.shouldEscalate && escalation.reason) {
    const handoffResult = await handoffConversation(
      authContext,
      conversationId,
      { reason: escalation.reason },
      db
    );
    finalAiEnabled = handoffResult.conversation.aiEnabled;

    await recordAuditLog(db, {
      organizationId,
      actorUserId: authContext.user.id,
      action: "ai_escalated",
      resourceType: "conversation",
      resourceId: conversationId,
      metadata: {
        reason: escalation.reason,
        intent: modelOutput.intent.intent,
      },
    });
  }

  return {
    deduplicated: false,
    conversationId,
    agentId: agent.id,
    message: persisted,
    intent: modelOutput.intent,
    extractedLead: modelOutput.extractedLead ?? null,
    tools: evaluatedTools,
    escalated: escalation.shouldEscalate,
    escalationReason: escalation.reason,
    aiEnabled: finalAiEnabled,
  };
}

