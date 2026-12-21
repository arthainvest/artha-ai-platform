import { and, asc, count, eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { messages } from "@/db/schema";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type { ListMessagesQuery } from "./message.schemas";

export type MessageRecord = typeof messages.$inferSelect;

export async function findMessageByExternalId(
  executor: DbExecutor,
  organizationId: string,
  externalMessageId: string
): Promise<MessageRecord | null> {
  const rows = await executor
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.organizationId, organizationId),
        eq(messages.externalMessageId, externalMessageId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

/**
 * Inserts a message idempotently when externalMessageId is provided.
 */
export async function insertMessageIdempotent(
  executor: DbExecutor,
  values: typeof messages.$inferInsert
): Promise<{ message: MessageRecord; created: boolean }> {
  if (values.externalMessageId) {
    const inserted = await executor
      .insert(messages)
      .values(values)
      .onConflictDoNothing({
        target: [messages.organizationId, messages.externalMessageId],
        where: sql`${messages.externalMessageId} IS NOT NULL`,
      })
      .returning();

    if (inserted[0]) {
      return { message: inserted[0], created: true };
    }

    const existing = await findMessageByExternalId(
      executor,
      values.organizationId,
      values.externalMessageId
    );
    if (existing) {
      return { message: existing, created: false };
    }
  }

  const rows = await executor.insert(messages).values(values).returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Failed to insert message");
  }
  return { message: row, created: true };
}

export async function listMessagesPaginated(
  db: Database,
  organizationId: string,
  conversationId: string,
  query: ListMessagesQuery
): Promise<{ rows: MessageRecord[]; total: number }> {
  const whereClause = and(
    eq(messages.organizationId, organizationId),
    eq(messages.conversationId, conversationId)
  );
  const offset = (query.page - 1) * query.limit;

  const [countResult, rows] = await Promise.all([
    db.select({ total: count() }).from(messages).where(whereClause),
    db
      .select()
      .from(messages)
      .where(whereClause)
      .orderBy(asc(messages.createdAt), asc(messages.id))
      .limit(query.limit)
      .offset(offset),
  ]);

  return {
    rows,
    total: Number(countResult[0]?.total ?? 0),
  };
}

