import { and, count, desc, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { leadActivities } from "@/db/schema";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type { ListActivitiesQuery } from "./activity.schemas";

export type LeadActivityRecord = typeof leadActivities.$inferSelect;

export async function insertLeadActivity(
  executor: DbExecutor,
  values: typeof leadActivities.$inferInsert
): Promise<LeadActivityRecord> {
  const rows = await executor
    .insert(leadActivities)
    .values(values)
    .returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Failed to insert lead activity");
  }
  return row;
}

export async function listLeadActivitiesPaginated(
  db: Database,
  organizationId: string,
  leadId: string,
  query: ListActivitiesQuery
): Promise<{ rows: LeadActivityRecord[]; total: number }> {
  const whereClause = and(
    eq(leadActivities.organizationId, organizationId),
    eq(leadActivities.leadId, leadId)
  );
  const offset = (query.page - 1) * query.limit;

  const [countResult, rows] = await Promise.all([
    db.select({ total: count() }).from(leadActivities).where(whereClause),
    db
      .select()
      .from(leadActivities)
      .where(whereClause)
      .orderBy(desc(leadActivities.createdAt), desc(leadActivities.id))
      .limit(query.limit)
      .offset(offset),
  ]);

  return {
    rows,
    total: Number(countResult[0]?.total ?? 0),
  };
}

