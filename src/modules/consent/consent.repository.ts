import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import type { Database } from "@/db";
import { consentRecords } from "@/db/schema/consent";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type {
  ConsentChannel,
  ConsentType,
  ListConsentsQuery,
} from "./consent.schemas";

export type ConsentRecord = typeof consentRecords.$inferSelect;

export async function findContactConsentRecords(
  executor: DbExecutor,
  organizationId: string,
  contactId: string,
  consentType?: ConsentType,
  channel?: ConsentChannel
): Promise<ConsentRecord[]> {
  const conditions: SQL[] = [
    eq(consentRecords.organizationId, organizationId),
    eq(consentRecords.contactId, contactId),
  ];
  if (consentType) {
    conditions.push(eq(consentRecords.consentType, consentType));
  }
  if (channel) {
    conditions.push(eq(consentRecords.channel, channel));
  }

  return executor
    .select()
    .from(consentRecords)
    .where(and(...conditions))
    .orderBy(desc(consentRecords.createdAt), desc(consentRecords.id));
}

export async function listContactConsentHistoryPaginated(
  db: Database,
  organizationId: string,
  contactId: string,
  filters: ListConsentsQuery
): Promise<{ items: ConsentRecord[]; total: number }> {
  const conditions: SQL[] = [
    eq(consentRecords.organizationId, organizationId),
    eq(consentRecords.contactId, contactId),
  ];
  if (filters.consentType) {
    conditions.push(eq(consentRecords.consentType, filters.consentType));
  }
  if (filters.channel) {
    conditions.push(eq(consentRecords.channel, filters.channel));
  }
  if (filters.status) {
    conditions.push(eq(consentRecords.status, filters.status));
  }

  const whereClause = and(...conditions);
  const offset = (filters.page - 1) * filters.limit;

  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(consentRecords)
      .where(whereClause)
      .orderBy(desc(consentRecords.createdAt), desc(consentRecords.id))
      .limit(filters.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(consentRecords)
      .where(whereClause),
  ]);

  return {
    items,
    total: countRows[0]?.count ?? 0,
  };
}

