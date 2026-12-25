import { getDb, type Database } from "@/db";
import { messages } from "@/db/schema";
import {
  buildPaginationMeta,
  type PaginatedResult,
} from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { hasPermission } from "@/modules/authorization/roles";
import { findContactById } from "@/modules/contacts/contact.repository";
import { findLeadById } from "@/modules/leads/lead.repository";
import { findOrganizationMembership } from "@/modules/organizations/organization.repository";
import {
  type ConversationDetailRow,
  type ConversationRecord,
  findConversationById,
  findConversationDetailById,
  insertConversation,
  listConversationsPaginated,
  updateConversationById,
} from "./conversation.repository";
import {
  assignConversationSchema,
  conversationIdParamSchema,
  createConversationSchema,
  listConversationsQuerySchema,
  type SafeConversation,
  type SafeConversationDetail,
  updateConversationSchema,
} from "./conversation.schemas";
import { evaluateConversationTransition } from "./conversation.transitions";

export function toSafeConversation(row: ConversationRecord): SafeConversation {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contactId: row.contactId,
    leadId: row.leadId,
    channel: row.channel,
    status: row.status,
    assignedUserId: row.assignedUserId,
    aiEnabled: row.aiEnabled,
    startedAt: row.startedAt,
    lastMessageAt: row.lastMessageAt,
    closedAt: row.closedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toSafeConversationDetail(
  detail: ConversationDetailRow
): SafeConversationDetail {
  return {
    ...toSafeConversation(detail.conversation),
    contact: detail.contact,
    lead: detail.lead,
  };
}

function formatZodIssues(
  issues: { path: PropertyKey[]; message: string }[]
): string {
  return issues
    .map((i) =>
      i.path.length > 0
        ? `${i.path.map(String).join(".")}: ${i.message}`
        : i.message
    )
    .join("; ");
}

export async function assertActiveAdvisorMember(
  db: Database,
  organizationId: string,
  userId: string
): Promise<void> {
  const membership = await findOrganizationMembership(
    db,
    organizationId,
    userId
  );
  if (!membership || membership.status !== "active") {
    throw new ValidationError(
      "Assigned advisor must be an active member of this organization"
    );
  }
}

export async function createConversation(
  context: AuthorizedRequestContext,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeConversation> {
  const parsed = createConversationSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const input = parsed.data;
  const organizationId = context.organization.id;

  const contact = await findContactById(db, organizationId, input.contactId);
  if (!contact || contact.lifecycleStatus === "archived") {
    throw new NotFoundError("Contact not found in this organization");
  }

  if (input.leadId) {
    const lead = await findLeadById(db, organizationId, input.leadId);
    if (!lead || lead.archivedAt) {
      throw new NotFoundError("Lead not found in this organization");
    }
    if (lead.contactId !== contact.id) {
      throw new UnprocessableEntityError(
        "Lead does not belong to the specified contact"
      );
    }
  }

  if (input.assignedUserId) {
    if (
      input.assignedUserId !== context.user.id &&
      !hasPermission(context.role, "conversations:assign")
    ) {
      throw new ForbiddenError(
        "Missing required permission: conversations:assign"
      );
    }
    await assertActiveAdvisorMember(db, organizationId, input.assignedUserId);
  }

  const created = await db.transaction(async (tx) => {
    const now = new Date();
    const row = await insertConversation(tx, {
      organizationId,
      contactId: contact.id,
      leadId: input.leadId ?? null,
      channel: input.channel,
      status: input.status,
      assignedUserId: input.assignedUserId ?? null,
      aiEnabled: input.aiEnabled,
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "conversation_created",
      resourceType: "conversation",
      resourceId: row.id,
      metadata: {
        contactId: row.contactId,
        leadId: row.leadId,
        channel: row.channel,
        aiEnabled: row.aiEnabled,
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "conversation.created",
      aggregateType: "conversation",
      aggregateId: row.id,
      payload: {
        conversationId: row.id,
        contactId: row.contactId,
        leadId: row.leadId,
        channel: row.channel,
        conversationStatus: row.status,
        aiEnabled: row.aiEnabled,
      },
      actorType: "user",
      actorUserId: context.user.id,
      origin: "api",
    });

    return row;
  });

  return toSafeConversation(created);
}

export async function listConversations(
  context: AuthorizedRequestContext,
  rawQuery: Record<string, unknown>,
  db: Database = getDb()
): Promise<PaginatedResult<SafeConversation>> {
  const parsed = listConversationsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const query = parsed.data;
  const { rows, total } = await listConversationsPaginated(
    db,
    context.organization.id,
    query
  );

  return {
    data: rows.map(toSafeConversation),
    pagination: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getConversationById(
  context: AuthorizedRequestContext,
  rawConversationId: string,
  db: Database = getDb()
): Promise<SafeConversationDetail> {
  const parsedId = conversationIdParamSchema.safeParse(rawConversationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid conversation ID format");
  }

  const detail = await findConversationDetailById(
    db,
    context.organization.id,
    parsedId.data
  );
  if (!detail) {
    throw new NotFoundError("Conversation not found");
  }

  return toSafeConversationDetail(detail);
}

export async function updateConversation(
  context: AuthorizedRequestContext,
  rawConversationId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeConversation> {
  const parsedId = conversationIdParamSchema.safeParse(rawConversationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid conversation ID format");
  }

  const parsed = updateConversationSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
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

  const input = parsed.data;

  if (input.leadId !== undefined && input.leadId !== null) {
    const lead = await findLeadById(db, organizationId, input.leadId);
    if (!lead || lead.archivedAt) {
      throw new NotFoundError("Lead not found in this organization");
    }
    if (lead.contactId !== existing.contactId) {
      throw new UnprocessableEntityError(
        "Lead does not belong to this conversation's contact"
      );
    }
  }

  const transition =
    input.status !== undefined
      ? evaluateConversationTransition(existing.status, input.status)
      : null;

  const updated = await db.transaction(async (tx) => {
    const row = await updateConversationById(tx, organizationId, conversationId, {
      ...(input.leadId !== undefined ? { leadId: input.leadId } : {}),
      ...(transition
        ? {
            status: transition.toStatus,
            ...(transition.closedAt !== undefined
              ? { closedAt: transition.closedAt }
              : {}),
          }
        : {}),
    });

    if (!row) {
      throw new NotFoundError("Conversation not found");
    }

    if (transition) {
      await tx.insert(messages).values({
        organizationId,
        conversationId: row.id,
        senderType: "system",
        senderId: null,
        content: `Conversation status changed from ${transition.fromStatus} to ${transition.toStatus}`,
        contentType: "system_event",
        metadata: {
          event: "status_changed",
          fromStatus: transition.fromStatus,
          toStatus: transition.toStatus,
        },
        createdAt: new Date(),
      });
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: transition ? transition.auditAction : "conversation_updated",
      resourceType: "conversation",
      resourceId: row.id,
      metadata: {
        updatedFields: Object.keys(input),
        ...(transition
          ? {
              fromStatus: transition.fromStatus,
              toStatus: transition.toStatus,
            }
          : {}),
      },
    });

    if (
      transition &&
      (transition.toStatus === "closed" ||
        (transition.fromStatus === "closed" && transition.toStatus === "open"))
    ) {
      await publishDomainEvent(tx, {
        organizationId,
        eventType:
          transition.toStatus === "closed"
            ? "conversation.closed"
            : "conversation.reopened",
        aggregateType: "conversation",
        aggregateId: row.id,
        payload: {
          conversationId: row.id,
          contactId: row.contactId,
          leadId: row.leadId,
          conversationStatus: row.status,
        },
        actorType: "user",
        actorUserId: context.user.id,
        origin: "api",
      });
    }

    return row;
  });

  return toSafeConversation(updated);
}

export async function assignConversation(
  context: AuthorizedRequestContext,
  rawConversationId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeConversation> {
  const parsedId = conversationIdParamSchema.safeParse(rawConversationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid conversation ID format");
  }

  const parsed = assignConversationSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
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

  const nextAssignee = parsed.data.assignedUserId;
  if (nextAssignee) {
    await assertActiveAdvisorMember(db, organizationId, nextAssignee);
  }

  const previousAssignee = existing.assignedUserId;
  const isReassignment = Boolean(previousAssignee && nextAssignee);

  const updated = await db.transaction(async (tx) => {
    const row = await updateConversationById(tx, organizationId, conversationId, {
      assignedUserId: nextAssignee,
    });

    if (!row) {
      throw new NotFoundError("Conversation not found");
    }

    await tx.insert(messages).values({
      organizationId,
      conversationId: row.id,
      senderType: "system",
      senderId: null,
      content: nextAssignee
        ? `Conversation ${isReassignment ? "reassigned" : "assigned"} to advisor`
        : "Conversation unassigned",
      contentType: "system_event",
      metadata: {
        event: isReassignment ? "conversation_reassigned" : "conversation_assigned",
        previousAssigneeId: previousAssignee,
        newAssigneeId: nextAssignee,
      },
      createdAt: new Date(),
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: isReassignment
        ? "conversation_reassigned"
        : "conversation_assigned",
      resourceType: "conversation",
      resourceId: row.id,
      metadata: {
        previousAssigneeId: previousAssignee,
        newAssigneeId: nextAssignee,
      },
    });

    if (previousAssignee !== nextAssignee) {
      await publishDomainEvent(tx, {
        organizationId,
        eventType: "conversation.assigned",
        aggregateType: "conversation",
        aggregateId: row.id,
        payload: {
          conversationId: row.id,
          contactId: row.contactId,
          previousAssigneeId: previousAssignee,
          assignedUserId: nextAssignee,
        },
        actorType: "user",
        actorUserId: context.user.id,
        origin: "api",
      });
    }

    return row;
  });

  return toSafeConversation(updated);
}

