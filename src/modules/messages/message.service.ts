import { and, eq } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { aiAgents } from "@/db/schema";
import {
  buildPaginationMeta,
  type PaginatedResult,
} from "@/lib/pagination";
import {
  type DbExecutor,
  recordAuditLog,
  sanitizeAuditMetadata,
} from "@/modules/audit/audit.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  ForbiddenError,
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
import {
  insertMessageIdempotent,
  listMessagesPaginated,
  type MessageRecord,
} from "./message.repository";
import {
  listMessagesQuerySchema,
  type MessageContentType,
  type SafeMessage,
  sendAdvisorMessageSchema,
} from "./message.schemas";

export function toSafeMessage(row: MessageRecord): SafeMessage {
  return {
    id: row.id,
    organizationId: row.organizationId,
    conversationId: row.conversationId,
    senderType: row.senderType,
    senderId: row.senderId,
    content: row.content,
    contentType: row.contentType,
    metadata: sanitizeAuditMetadata(row.metadata),
    externalMessageId: row.externalMessageId,
    createdAt: row.createdAt,
  };
}

export async function listConversationMessages(
  context: AuthorizedRequestContext,
  rawConversationId: string,
  rawQuery: Record<string, unknown>,
  db: Database = getDb()
): Promise<PaginatedResult<SafeMessage>> {
  const parsedId = conversationIdParamSchema.safeParse(rawConversationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid conversation ID format");
  }

  const parsedQuery = listMessagesQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    throw new ValidationError(
      parsedQuery.error.issues.map((i) => i.message).join("; ")
    );
  }

  const organizationId = context.organization.id;
  const conversationId = parsedId.data;

  const conversation = await findConversationById(
    db,
    organizationId,
    conversationId
  );
  if (!conversation) {
    throw new NotFoundError("Conversation not found");
  }

  const { rows, total } = await listMessagesPaginated(
    db,
    organizationId,
    conversationId,
    parsedQuery.data
  );

  return {
    data: rows.map(toSafeMessage),
    pagination: buildPaginationMeta(
      parsedQuery.data.page,
      parsedQuery.data.limit,
      total
    ),
  };
}

/**
 * Persists an advisor-sent message. Derives senderId strictly from context.user.id.
 */
export async function sendAdvisorMessage(
  context: AuthorizedRequestContext,
  rawConversationId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<{ message: SafeMessage; created: boolean }> {
  const parsedId = conversationIdParamSchema.safeParse(rawConversationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid conversation ID format");
  }

  const parsed = sendAdvisorMessageSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const organizationId = context.organization.id;
  const conversationId = parsedId.data;
  const existing = await findConversationById(
    db,
    organizationId,
    conversationId
  );
  if (!existing) {
    throw new NotFoundError("Conversation not found");
  }

  if (existing.status === "closed") {
    throw new UnprocessableEntityError(
      "Cannot send messages to a closed conversation"
    );
  }

  const input = parsed.data;
  const now = new Date();

  const result = await db.transaction(async (tx) => {
    const { message, created } = await insertMessageIdempotent(tx, {
      organizationId,
      conversationId,
      senderType: "user",
      senderId: context.user.id,
      content: input.content,
      contentType: input.contentType,
      metadata: sanitizeAuditMetadata(input.metadata),
      externalMessageId: input.externalMessageId ?? null,
      createdAt: now,
    });

    if (created) {
      await updateConversationById(tx, organizationId, conversationId, {
        lastMessageAt: message.createdAt,
      });

      await recordAuditLog(tx, {
        organizationId,
        actorUserId: context.user.id,
        action: "message_sent",
        resourceType: "message",
        resourceId: message.id,
        metadata: {
          conversationId,
          senderType: "user",
          contentType: message.contentType,
        },
      });

      await publishDomainEvent(tx, {
        organizationId,
        eventType: "message.sent",
        aggregateType: "message",
        aggregateId: message.id,
        payload: {
          messageId: message.id,
          conversationId,
          contactId: existing.contactId,
          senderType: "user",
          contentType: message.contentType,
        },
        actorType: "user",
        actorUserId: context.user.id,
        origin: "api",
      });
    }

    return { message, created };
  });

  return {
    message: toSafeMessage(result.message),
    created: result.created,
  };
}

/**
 * Trusted internal boundary for channel adapters (e.g. website widget) to ingest
 * a customer message. Not exposed directly to unauthenticated callers.
 */
export async function appendCustomerMessageInternal(
  input: {
    organizationId: string;
    conversationId: string;
    contactId: string;
    content: string;
    contentType?: MessageContentType;
    externalMessageId?: string | null;
    metadata?: Record<string, unknown>;
  },
  db: Database = getDb()
): Promise<{ message: SafeMessage; created: boolean }> {
  const conversation = await findConversationById(
    db,
    input.organizationId,
    input.conversationId
  );
  if (!conversation) {
    throw new NotFoundError("Conversation not found");
  }
  if (conversation.contactId !== input.contactId) {
    throw new ForbiddenError("Contact does not match conversation");
  }
  if (conversation.status === "closed") {
    throw new UnprocessableEntityError(
      "Cannot append customer message to a closed conversation"
    );
  }

  const now = new Date();
  const result = await db.transaction(async (tx) => {
    const { message, created } = await insertMessageIdempotent(tx, {
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      senderType: "contact",
      senderId: input.contactId,
      content: input.content,
      contentType: input.contentType ?? "text",
      metadata: sanitizeAuditMetadata(input.metadata ?? {}),
      externalMessageId: input.externalMessageId ?? null,
      createdAt: now,
    });

    if (created) {
      await updateConversationById(
        tx,
        input.organizationId,
        input.conversationId,
        { lastMessageAt: message.createdAt }
      );

      await publishDomainEvent(tx, {
        organizationId: input.organizationId,
        eventType: "message.received",
        aggregateType: "message",
        aggregateId: message.id,
        payload: {
          messageId: message.id,
          conversationId: input.conversationId,
          contactId: input.contactId,
          senderType: "contact",
          contentType: message.contentType,
        },
        actorType: "system",
        actorUserId: null,
        origin: "api",
      });
    }

    return { message, created };
  });

  return {
    message: toSafeMessage(result.message),
    created: result.created,
  };
}

/**
 * Trusted internal boundary for the future AI engine (Phase B5).
 * Validates AI agent organization ownership and conversation aiEnabled state.
 */
export async function appendAiAgentMessageInternal(
  input: {
    organizationId: string;
    conversationId: string;
    aiAgentId: string;
    content: string;
    contentType?: MessageContentType;
    metadata?: Record<string, unknown>;
  },
  db: Database = getDb()
): Promise<SafeMessage> {
  const conversation = await findConversationById(
    db,
    input.organizationId,
    input.conversationId
  );
  if (!conversation) {
    throw new NotFoundError("Conversation not found");
  }
  if (conversation.status === "closed") {
    throw new UnprocessableEntityError(
      "Cannot append AI message to a closed conversation"
    );
  }
  if (!conversation.aiEnabled) {
    throw new UnprocessableEntityError(
      "AI is currently paused or handed off for this conversation"
    );
  }

  const agentRows = await db
    .select()
    .from(aiAgents)
    .where(
      and(
        eq(aiAgents.organizationId, input.organizationId),
        eq(aiAgents.id, input.aiAgentId)
      )
    )
    .limit(1);

  if (!agentRows[0] || agentRows[0].status !== "active") {
    throw new ForbiddenError("AI agent does not belong to this organization");
  }

  const now = new Date();
  const created = await db.transaction(async (tx) => {
    const { message } = await insertMessageIdempotent(tx, {
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      senderType: "ai_agent",
      senderId: input.aiAgentId,
      content: input.content,
      contentType: input.contentType ?? "text",
      metadata: sanitizeAuditMetadata(input.metadata ?? {}),
      createdAt: now,
    });

    await updateConversationById(
      tx,
      input.organizationId,
      input.conversationId,
      { lastMessageAt: message.createdAt }
    );

    return message;
  });

  return toSafeMessage(created);
}

/**
 * Trusted internal helper for recording system lifecycle events in messages.
 */
export async function appendSystemMessageInternal(
  executor: DbExecutor,
  input: {
    organizationId: string;
    conversationId: string;
    content: string;
    metadata?: Record<string, unknown>;
  }
): Promise<MessageRecord> {
  const { message } = await insertMessageIdempotent(executor, {
    organizationId: input.organizationId,
    conversationId: input.conversationId,
    senderType: "system",
    senderId: null,
    content: input.content,
    contentType: "system_event",
    metadata: sanitizeAuditMetadata(input.metadata ?? {}),
    createdAt: new Date(),
  });
  return message;
}

