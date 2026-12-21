import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Database } from "@/db";
import { contacts } from "@/db/schema";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type { ListContactsQuery } from "./contact.schemas";

export type ContactRecord = typeof contacts.$inferSelect;

export async function findContactById(
  executor: DbExecutor,
  organizationId: string,
  contactId: string
): Promise<ContactRecord | null> {
  const rows = await executor
    .select()
    .from(contacts)
    .where(
      and(eq(contacts.organizationId, organizationId), eq(contacts.id, contactId))
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function insertContact(
  executor: DbExecutor,
  values: typeof contacts.$inferInsert
): Promise<ContactRecord> {
  const rows = await executor.insert(contacts).values(values).returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Failed to insert contact");
  }
  return row;
}

export async function updateContactById(
  executor: DbExecutor,
  organizationId: string,
  contactId: string,
  patch: Partial<typeof contacts.$inferInsert>
): Promise<ContactRecord | null> {
  const rows = await executor
    .update(contacts)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(
      and(eq(contacts.organizationId, organizationId), eq(contacts.id, contactId))
    )
    .returning();

  return rows[0] ?? null;
}

export async function findPotentialDuplicateContacts(
  executor: DbExecutor,
  organizationId: string,
  criteria: { email?: string | null; phone?: string | null; excludeId?: string }
): Promise<ContactRecord[]> {
  const matchClauses: SQL[] = [];
  if (criteria.email) {
    matchClauses.push(sql`lower(${contacts.email}) = ${criteria.email}`);
  }
  if (criteria.phone) {
    matchClauses.push(eq(contacts.phone, criteria.phone));
  }

  if (matchClauses.length === 0) {
    return [];
  }

  const conditions: SQL[] = [
    eq(contacts.organizationId, organizationId),
    ne(contacts.lifecycleStatus, "archived"),
    or(...matchClauses)!,
  ];

  if (criteria.excludeId) {
    conditions.push(ne(contacts.id, criteria.excludeId));
  }

  return executor
    .select()
    .from(contacts)
    .where(and(...conditions))
    .limit(10);
}

export async function listContactsPaginated(
  db: Database,
  organizationId: string,
  query: ListContactsQuery
): Promise<{ rows: ContactRecord[]; total: number }> {
  const conditions: SQL[] = [eq(contacts.organizationId, organizationId)];

  if (query.lifecycleStatus) {
    conditions.push(eq(contacts.lifecycleStatus, query.lifecycleStatus));
  } else if (!query.includeArchived) {
    conditions.push(ne(contacts.lifecycleStatus, "archived"));
  }

  if (query.source) {
    conditions.push(eq(contacts.source, query.source));
  }

  if (query.assignedUserId) {
    conditions.push(eq(contacts.assignedUserId, query.assignedUserId));
  }

  if (query.email) {
    conditions.push(sql`lower(${contacts.email}) = ${query.email}`);
  }

  if (query.phone) {
    conditions.push(eq(contacts.phone, query.phone));
  }

  if (query.createdFrom) {
    conditions.push(gte(contacts.createdAt, query.createdFrom));
  }

  if (query.createdTo) {
    conditions.push(lte(contacts.createdAt, query.createdTo));
  }

  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(
      or(
        ilike(contacts.firstName, pattern),
        ilike(contacts.lastName, pattern),
        ilike(contacts.email, pattern),
        ilike(contacts.phone, pattern)
      )!
    );
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countResult, rows] = await Promise.all([
    db.select({ total: count() }).from(contacts).where(whereClause),
    db
      .select()
      .from(contacts)
      .where(whereClause)
      .orderBy(desc(contacts.createdAt), desc(contacts.id))
      .limit(query.limit)
      .offset(offset),
  ]);

  return {
    rows,
    total: Number(countResult[0]?.total ?? 0),
  };
}

