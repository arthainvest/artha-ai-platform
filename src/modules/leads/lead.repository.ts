import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  isNull,
  lte,
  or,
  type SQL,
} from "drizzle-orm";
import type { Database } from "@/db";
import { contacts, leads } from "@/db/schema";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type { ListLeadsQuery } from "./lead.schemas";

export type LeadRecord = typeof leads.$inferSelect;

export async function findLeadById(
  executor: DbExecutor,
  organizationId: string,
  leadId: string
): Promise<LeadRecord | null> {
  const rows = await executor
    .select()
    .from(leads)
    .where(and(eq(leads.organizationId, organizationId), eq(leads.id, leadId)))
    .limit(1);

  return rows[0] ?? null;
}

export async function insertLead(
  executor: DbExecutor,
  values: typeof leads.$inferInsert
): Promise<LeadRecord> {
  const rows = await executor.insert(leads).values(values).returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Failed to insert lead");
  }
  return row;
}

export async function updateLeadById(
  executor: DbExecutor,
  organizationId: string,
  leadId: string,
  patch: Partial<typeof leads.$inferInsert>
): Promise<LeadRecord | null> {
  const rows = await executor
    .update(leads)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(and(eq(leads.organizationId, organizationId), eq(leads.id, leadId)))
    .returning();

  return rows[0] ?? null;
}

export async function listLeadsPaginated(
  db: Database,
  organizationId: string,
  query: ListLeadsQuery
): Promise<{ rows: LeadRecord[]; total: number }> {
  const conditions: SQL[] = [eq(leads.organizationId, organizationId)];

  if (!query.includeArchived) {
    conditions.push(isNull(leads.archivedAt));
  }
  if (query.status) {
    conditions.push(eq(leads.status, query.status));
  }
  if (query.priority) {
    conditions.push(eq(leads.priority, query.priority));
  }
  if (query.source) {
    conditions.push(eq(leads.source, query.source));
  }
  if (query.assignedUserId) {
    conditions.push(eq(leads.assignedUserId, query.assignedUserId));
  }
  if (query.contactId) {
    conditions.push(eq(leads.contactId, query.contactId));
  }
  if (query.productInterest) {
    conditions.push(ilike(leads.productInterest, `%${query.productInterest}%`));
  }
  if (query.followUpFrom) {
    conditions.push(gte(leads.nextFollowUpAt, query.followUpFrom));
  }
  if (query.followUpTo) {
    conditions.push(lte(leads.nextFollowUpAt, query.followUpTo));
  }
  if (query.createdFrom) {
    conditions.push(gte(leads.createdAt, query.createdFrom));
  }
  if (query.createdTo) {
    conditions.push(lte(leads.createdAt, query.createdTo));
  }
  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(
      or(
        ilike(leads.title, pattern),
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
      .from(leads)
      .innerJoin(
        contacts,
        and(
          eq(leads.organizationId, contacts.organizationId),
          eq(leads.contactId, contacts.id)
        )
      )
      .where(whereClause),
    db
      .select({ lead: leads })
      .from(leads)
      .innerJoin(
        contacts,
        and(
          eq(leads.organizationId, contacts.organizationId),
          eq(leads.contactId, contacts.id)
        )
      )
      .where(whereClause)
      .orderBy(desc(leads.createdAt), desc(leads.id))
      .limit(query.limit)
      .offset(offset),
  ]);

  return {
    rows: joinedRows.map((r) => r.lead),
    total: Number(countResult[0]?.total ?? 0),
  };
}

