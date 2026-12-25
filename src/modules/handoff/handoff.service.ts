import { getDb, type Database } from "@/db";
import { type DbExecutor, recordAuditLog } from "@/modules/audit/audit.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { hasPermission } from "@/modules/authorization/roles";
import {
  findConversationById,
  updateConversationById,
} from "@/modules/conversations/conversation.repository";
import {
  conversationIdParamSchema,
  type SafeConversation,
} from "@/modules/conversations/conversation.schemas";
import {
  assertActiveAdvisorMember,
  toSafeConversation,
} from "@/modules/conversations/conversation.service";
import { appendSystemMessageInternal } from "@/modules/messages/message.service";
import {
  aiControlSchema,
  handoffConversationSchema,
} from "./handoff.schemas";

/**
 * Transfers a conversation from AI handling to a human advisor.
 * Disables AI, updates status to waiting_advisor, optionally assigns an advisor,
 * and records both a system event and an audit log atomically.
 */
export async function handoffConversation(
  context: AuthorizedRequestContext,
  rawConversationId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<{ conversation: SafeConversation; handedOff: boolean }> {
  const parsedId = conversationIdParamSchema.safeParse(rawConversationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid conversation ID format");
  }

  const parsed = handoffConversationSchema.safeParse(rawInput);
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
      "Cannot hand off a closed conversation"
    );
  }

  const { assignedUserId, reason } = parsed.data;

  if (assignedUserId) {
    if (
      assignedUserId !== context.user.id &&
      !hasPermission(context.role, "conversations:assign")
    ) {
      throw new ForbiddenError(
        "Missing required permission: conversations:assign"
      );
    }
    await assertActiveAdvisorMember(db, organizationId, assignedUserId);
  }

  const targetAssignee =
    assignedUserId !== undefined ? assignedUserId : existing.assignedUserId;

  // Idempotent guard against duplicate handoff requests
  if (
    !existing.aiEnabled &&
    existing.status === "waiting_advisor" &&
    existing.assignedUserId === targetAssignee
  ) {
    return {
      conversation: toSafeConversation(existing),
      handedOff: false,
    };
  }

  const updated = await db.transaction(async (tx) =>
    applyHandoffInTransaction(tx, {
      organizationId,
      actorUserId: context.user.id,
      existing,
      targetAssignee,
      reason,
    })
  );

  return {
    conversation: toSafeConversation(updated),
    handedOff: true,
  };
}

/**
 * Shared transactional handoff helper so callers (including AI orchestration)
 * can atomically disable AI and transition to waiting_advisor inside an
 * existing transaction.
 */
export async function applyHandoffInTransaction(
  tx: DbExecutor,
  params: {
    organizationId: string;
    actorUserId: string;
    existing: Awaited<ReturnType<typeof findConversationById>> & object;
    targetAssignee: string | null;
    reason: string;
  }
) {
  const { organizationId, actorUserId, existing, targetAssignee, reason } =
    params;
  const row = await updateConversationById(tx, organizationId, existing.id, {
    aiEnabled: false,
    status: "waiting_advisor",
    assignedUserId: targetAssignee,
  });

  if (!row) {
    throw new NotFoundError("Conversation not found");
  }

  await appendSystemMessageInternal(tx, {
    organizationId,
    conversationId: row.id,
    content: "Conversation handed off to human advisor",
    metadata: {
      event: "human_handoff",
      reason,
      assignedUserId: targetAssignee,
    },
  });

  await recordAuditLog(tx, {
    organizationId,
    actorUserId,
    action: "human_handoff",
    resourceType: "conversation",
    resourceId: row.id,
    metadata: {
      reason,
      previousAiEnabled: existing.aiEnabled,
      previousAssigneeId: existing.assignedUserId,
      newAssigneeId: targetAssignee,
    },
  });

  await publishDomainEvent(tx, {
    organizationId,
    eventType: "conversation.handoff_requested",
    aggregateType: "conversation",
    aggregateId: row.id,
    payload: {
      conversationId: row.id,
      contactId: row.contactId,
      leadId: row.leadId,
      assignedUserId: targetAssignee,
      aiEnabled: false,
      conversationStatus: row.status,
    },
    actorType: "user",
    actorUserId,
    origin: "api",
  });

  return row;
}

export async function pauseConversationAi(
  context: AuthorizedRequestContext,
  rawConversationId: string,
  rawInput: unknown = {},
  db: Database = getDb()
): Promise<{ conversation: SafeConversation; changed: boolean }> {
  const parsedId = conversationIdParamSchema.safeParse(rawConversationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid conversation ID format");
  }

  const parsed = aiControlSchema.safeParse(rawInput ?? {});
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
      "Cannot modify AI state on a closed conversation"
    );
  }

  if (!existing.aiEnabled) {
    return {
      conversation: toSafeConversation(existing),
      changed: false,
    };
  }

  const updated = await db.transaction(async (tx) => {
    const row = await updateConversationById(tx, organizationId, conversationId, {
      aiEnabled: false,
    });

    if (!row) {
      throw new NotFoundError("Conversation not found");
    }

    await appendSystemMessageInternal(tx, {
      organizationId,
      conversationId: row.id,
      content: "AI assistance paused",
      metadata: {
        event: "ai_paused",
        ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
      },
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "ai_paused",
      resourceType: "conversation",
      resourceId: row.id,
      metadata: parsed.data.reason ? { reason: parsed.data.reason } : {},
    });

    return row;
  });

  return {
    conversation: toSafeConversation(updated),
    changed: true,
  };
}

export async function resumeConversationAi(
  context: AuthorizedRequestContext,
  rawConversationId: string,
  rawInput: unknown = {},
  db: Database = getDb()
): Promise<{ conversation: SafeConversation; changed: boolean }> {
  const parsedId = conversationIdParamSchema.safeParse(rawConversationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid conversation ID format");
  }

  const parsed = aiControlSchema.safeParse(rawInput ?? {});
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

  if (existing.status === "closed" || existing.status === "resolved") {
    throw new UnprocessableEntityError(
      `Cannot resume AI on a "${existing.status}" conversation`
    );
  }

  if (existing.aiEnabled) {
    return {
      conversation: toSafeConversation(existing),
      changed: false,
    };
  }

  const updated = await db.transaction(async (tx) => {
    const row = await updateConversationById(tx, organizationId, conversationId, {
      aiEnabled: true,
    });

    if (!row) {
      throw new NotFoundError("Conversation not found");
    }

    await appendSystemMessageInternal(tx, {
      organizationId,
      conversationId: row.id,
      content: "AI assistance resumed",
      metadata: {
        event: "ai_resumed",
        ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
      },
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "ai_resumed",
      resourceType: "conversation",
      resourceId: row.id,
      metadata: parsed.data.reason ? { reason: parsed.data.reason } : {},
    });

    return row;
  });

  return {
    conversation: toSafeConversation(updated),
    changed: true,
  };
}

