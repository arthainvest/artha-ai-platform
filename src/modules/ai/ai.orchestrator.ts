import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import {
  findConversationById,
  findConversationByIdForUpdate,
  updateConversationById,
} from "@/modules/conversations/conversation.repository";
import { conversationIdParamSchema } from "@/modules/conversations/conversation.schemas";
import { applyHandoffInTransaction } from "@/modules/handoff/handoff.service";
import type { KnowledgeCitation } from "@/modules/knowledge/knowledge.types";
import { retrieveApprovedKnowledge } from "@/modules/knowledge/retrieval/retrieval.service";
import type { RetrievalResult } from "@/modules/knowledge/retrieval/retrieval.types";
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
import {
  acquireAiExecutionLease,
  completeAiExecutionLease,
  failAiExecutionLease,
  type AiExecutionLease,
} from "./ai.execution";
import { buildAiConversationContext } from "./ai.context";
import {
  buildFinancialSafetySystemPrompt,
  parseModelStructuredOutput,
  PROMPT_TEMPLATE_VERSION,
  validateModelCitations,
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

const SIMPLE_GREETING_REGEX =
  /^(hi|hello|hey|namaste|good\s+(morning|afternoon|evening))[\s!.,]*$/i;

export interface ProcessConversationAiResult {
  deduplicated: boolean;
  conversationId: string;
  agentId: string | null;
  message: SafeMessage | null;
  intent: IntentClassification | null;
  extractedLead: LeadExtractionProposal | null;
  citations: KnowledgeCitation[];
  tools: EvaluatedToolResult[];
  escalated: boolean;
  escalationReason: string | null;
  aiEnabled: boolean;
}

export interface OrchestratorDeps {
  db?: Database;
  providerResolver?: (providerName: string) => AiProvider;
  knowledgeRetriever?: (
    organizationId: string,
    query: string
  ) => Promise<RetrievalResult>;
  executionLeaseEnabled?: boolean;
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

function getLatestCustomerQuery(
  recentMessages: readonly AiContextMessage[]
): string | null {
  for (let i = recentMessages.length - 1; i >= 0; i--) {
    const msg = recentMessages[i];
    if (msg.senderType === "contact" && msg.content.trim().length > 0) {
      return msg.content.trim();
    }
  }
  return null;
}

export async function processConversationWithAi(
  authContext: AuthorizedRequestContext,
  rawConversationId: string,
  rawRequest: unknown = {},
  deps: OrchestratorDeps = {}
): Promise<ProcessConversationAiResult> {
  const db = deps.db ?? getDb();
  const providerResolver = deps.providerResolver ?? getAiProvider;
  const knowledgeRetriever =
    deps.knowledgeRetriever ??
    ((orgId, q) => retrieveApprovedKnowledge(orgId, q, {}, { db }));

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
  // Scope idempotency key to both organization and conversation to prevent cross-conversation collisions
  const externalRunId = idempotencyKey
    ? `ai-run:${conversationId}:${idempotencyKey}`
    : null;

  if (externalRunId) {
    const existingMsg = await findMessageByExternalId(
      db,
      organizationId,
      externalRunId
    );
    if (existingMsg && existingMsg.conversationId === conversationId) {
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
        citations: [],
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

  let retrievalResult: RetrievalResult = {
    chunks: [],
    citations: [],
    mode: "lexical_only",
    sufficientKnowledge: false,
  };

  const customerQuery = getLatestCustomerQuery(
    builtContext.context.recentMessages
  );
  if (customerQuery && !SIMPLE_GREETING_REGEX.test(customerQuery)) {
    retrievalResult = await knowledgeRetriever(organizationId, customerQuery);
    if (retrievalResult.chunks.length > 0) {
      builtContext.context.knowledgeContext = {
        mode: retrievalResult.mode,
        sufficientKnowledge: retrievalResult.sufficientKnowledge,
        chunks: retrievalResult.chunks.map((chunk, idx) => ({
          sourceId:
            retrievalResult.citations[idx]?.sourceId ?? `SRC-${idx + 1}`,
          documentTitle: chunk.documentTitle,
          documentVersion: chunk.documentVersion,
          pageNumber: chunk.pageNumber,
          sectionHeading: chunk.sectionHeading,
          content: chunk.content,
        })),
      };
    }
  }

  const systemPrompt = buildFinancialSafetySystemPrompt(
    agent,
    builtContext.context
  );
  const providerMessages = buildProviderMessages(
    builtContext.context.recentMessages
  );

  const useLease =
    deps.executionLeaseEnabled ?? (deps.db === undefined && Boolean(idempotencyKey));
  let executionLease: AiExecutionLease | undefined;

  if (useLease && idempotencyKey) {
    const leaseRes = await acquireAiExecutionLease(db, {
      organizationId,
      conversationId,
      idempotencyKey,
    });
    if (!leaseRes.acquired && leaseRes.alreadyCompleted) {
      const existingMsg = externalRunId
        ? await findMessageByExternalId(db, organizationId, externalRunId)
        : null;
      const conv = await findConversationById(
        db,
        organizationId,
        conversationId
      );
      return {
        deduplicated: true,
        conversationId,
        agentId: existingMsg?.senderId ?? null,
        message: existingMsg ? toSafeMessage(existingMsg) : null,
        intent: null,
        extractedLead: null,
        citations: [],
        tools: [],
        escalated: false,
        escalationReason: null,
        aiEnabled: conv?.aiEnabled ?? false,
      };
    }
    executionLease = leaseRes.lease;
  }

  const provider = providerResolver(agent.modelProvider);
  let providerResponse;
  try {
    providerResponse = await provider.generateResponse({
      model: agent.modelName,
      systemPrompt,
      messages: providerMessages,
      maxTokens: Math.min(parsedAgentConfig.maxTokens, env.AI_MAX_OUTPUT_TOKENS),
      temperature: parsedAgentConfig.temperature,
      timeoutMs: env.ANTHROPIC_TIMEOUT_MS,
    });
  } catch (error) {
    if (executionLease) {
      await failAiExecutionLease(db, executionLease).catch(() => undefined);
    }
    throw error;
  }

  const modelOutput = parseModelStructuredOutput(providerResponse.rawText);
  const replyRedaction = redactSensitiveText(modelOutput.reply);
  const safeReply = replyRedaction.sanitizedText;

  const { validCitations } = validateModelCitations(
    modelOutput.citations,
    retrievalResult.citations
  );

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

  // Lock conversation row and recheck state atomically inside persistence transaction
  const { savedMessage, finalAiEnabled } = await db.transaction(async (tx) => {
    const lockedConv = await findConversationByIdForUpdate(
      tx,
      organizationId,
      conversationId
    );
    if (
      !lockedConv ||
      lockedConv.status === "closed" ||
      lockedConv.status === "resolved" ||
      !lockedConv.aiEnabled
    ) {
      throw new UnprocessableEntityError(
        "Conversation was closed or AI was paused before response could be persisted"
      );
    }

    let persistedMsg: SafeMessage | null = null;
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
          citations: validCitations,
          retrievalMode: retrievalResult.mode,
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
      persistedMsg = toSafeMessage(message);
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
        citationCount: validCitations.length,
        escalated: escalation.shouldEscalate,
        sensitiveDataRedacted: builtContext.sensitiveInputDetected,
        inputTokens: providerResponse.usage.inputTokens,
        outputTokens: providerResponse.usage.outputTokens,
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "ai.intent_classified",
      aggregateType: "conversation",
      aggregateId: conversationId,
      payload: {
        conversationId,
        contactId: lockedConv.contactId,
        leadId: lockedConv.leadId,
        agentId: agent.id,
        intent: modelOutput.intent.intent,
        confidence: modelOutput.intent.confidence,
        requiresHuman: modelOutput.intent.requiresHuman,
      },
      actorType: "ai_agent",
      actorUserId: authContext.user.id,
      origin: "ai",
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

    let nextAiEnabled: boolean = lockedConv.aiEnabled;
    if (escalation.shouldEscalate && escalation.reason) {
      const handedOffConv = await applyHandoffInTransaction(tx, {
        organizationId,
        actorUserId: authContext.user.id,
        existing: lockedConv,
        targetAssignee: lockedConv.assignedUserId,
        reason: escalation.reason,
      });
      nextAiEnabled = handedOffConv.aiEnabled;

      await recordAuditLog(tx, {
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

    return { savedMessage: persistedMsg, finalAiEnabled: nextAiEnabled };
  });

  if (executionLease) {
    await completeAiExecutionLease(db, executionLease, {
      resultMessageId: savedMessage?.id ?? null,
      inputTokens: providerResponse.usage?.inputTokens ?? null,
      outputTokens: providerResponse.usage?.outputTokens ?? null,
    }).catch(() => undefined);
  }

  return {
    deduplicated: false,
    conversationId,
    agentId: agent.id,
    message: savedMessage,
    intent: modelOutput.intent,
    extractedLead: modelOutput.extractedLead ?? null,
    citations: validCitations,
    tools: evaluatedTools,
    escalated: escalation.shouldEscalate,
    escalationReason: escalation.reason,
    aiEnabled: finalAiEnabled,
  };
}
