import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Database } from "@/db";
import { contacts, conversations, leads } from "@/db/schema";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type { LeadStatus } from "@/modules/leads/lead.transitions";
import type { ListConversationsQuery } from "./conversation.schemas";

export type ConversationRecord = typeof conversations.$inferSelect;

export interface ConversationDetailRow {
  conversation: ConversationRecord;
  contact: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    phone: string | null;
  };
  lead: {
    id: string;
    title: string;
    status: LeadStatus;
  } | null;
}

export async function findConversationById(
  executor: DbExecutor,
  organizationId: string,
  conversationId: string
): Promise<ConversationRecord | null> {
  const rows = await executor
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.organizationId, organizationId),
        eq(conversations.id, conversationId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function findConversationByIdForUpdate(
  executor: DbExecutor,
  organizationId: string,
  conversationId: string
): Promise<ConversationRecord | null> {
  const rows = await executor
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.organizationId, organizationId),
        eq(conversations.id, conversationId)
      )
    )
    .for("update")
    .limit(1);

  return rows[0] ?? null;
}

export async function findConversationDetailById(
  db: Database,
  organizationId: string,
  conversationId: string
): Promise<ConversationDetailRow | null> {
  const rows = await db
    .select({
      conversation: conversations,
      contactId: contacts.id,
      contactFirstName: contacts.firstName,
      contactLastName: contacts.lastName,
      contactEmail: contacts.email,
      contactPhone: contacts.phone,
      leadId: leads.id,
      leadTitle: leads.title,
      leadStatus: leads.status,
    })
    .from(conversations)
    .innerJoin(
      contacts,
      and(
        eq(conversations.organizationId, contacts.organizationId),
        eq(conversations.contactId, contacts.id)
      )
    )
    .leftJoin(
      leads,
      and(
        eq(conversations.organizationId, leads.organizationId),
        eq(conversations.leadId, leads.id)
      )
    )
    .where(
      and(
        eq(conversations.organizationId, organizationId),
        eq(conversations.id, conversationId)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  return {
    conversation: row.conversation,
    contact: {
      id: row.contactId,
      firstName: row.contactFirstName,
      lastName: row.contactLastName,
      email: row.contactEmail,
      phone: row.contactPhone,
    },
    lead:
      row.leadId && row.leadTitle && row.leadStatus
        ? {
            id: row.leadId,
            title: row.leadTitle,
            status: row.leadStatus,
          }
        : null,
  };
}

export async function insertConversation(
  executor: DbExecutor,
  values: typeof conversations.$inferInsert
): Promise<ConversationRecord> {
  const rows = await executor.insert(conversations).values(values).returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Failed to insert conversation");
  }
  return row;
}

export async function updateConversationById(
  executor: DbExecutor,
  organizationId: string,
  conversationId: string,
  patch: Partial<typeof conversations.$inferInsert>
): Promise<ConversationRecord | null> {
  const rows = await executor
    .update(conversations)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(conversations.organizationId, organizationId),
        eq(conversations.id, conversationId)
      )
    )
    .returning();

  return rows[0] ?? null;
}

export async function listConversationsPaginated(
  db: Database,
  organizationId: string,
  query: ListConversationsQuery
): Promise<{ rows: ConversationRecord[]; total: number }> {
  const conditions: SQL[] = [eq(conversations.organizationId, organizationId)];

  if (query.contactId) {
    conditions.push(eq(conversations.contactId, query.contactId));
  }
  if (query.leadId) {
    conditions.push(eq(conversations.leadId, query.leadId));
  }
  if (query.status) {
    conditions.push(eq(conversations.status, query.status));
  }
  if (query.channel) {
    conditions.push(eq(conversations.channel, query.channel));
  }
  if (query.assignedUserId) {
    conditions.push(eq(conversations.assignedUserId, query.assignedUserId));
  }
  if (query.createdFrom) {
    conditions.push(gte(conversations.createdAt, query.createdFrom));
  }
  if (query.createdTo) {
    conditions.push(lte(conversations.createdAt, query.createdTo));
  }
  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(
      or(
        ilike(contacts.firstName, pattern),
        ilike(contacts.lastName, pattern),
        ilike(contacts.email, pattern)
      )!
    );
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countResult, joinedRows] = await Promise.all([
    db
      .select({ total: count() })
      .from(conversations)
      .innerJoin(
        contacts,
        and(
          eq(conversations.organizationId, contacts.organizationId),
          eq(conversations.contactId, contacts.id)
        )
      )
      .where(whereClause),
    db
      .select({ conversation: conversations })
      .from(conversations)
      .innerJoin(
        contacts,
        and(
          eq(conversations.organizationId, contacts.organizationId),
          eq(conversations.contactId, contacts.id)
        )
      )
      .where(whereClause)
      .orderBy(
        desc(
          sql`COALESCE(${conversations.lastMessageAt}, ${conversations.startedAt})`
        ),
        desc(conversations.id)
      )
      .limit(query.limit)
      .offset(offset),
  ]);

  return {
    rows: joinedRows.map((r) => r.conversation),
    total: Number(countResult[0]?.total ?? 0),
  };
}

