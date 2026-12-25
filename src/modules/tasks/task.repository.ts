import {
  and,
  asc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Database } from "@/db";
import { followUpTasks } from "@/db/schema/tasks";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type { ListTasksQuery } from "./task.schemas";

export type FollowUpTaskRecord = typeof followUpTasks.$inferSelect;

export async function findTaskById(
  executor: DbExecutor,
  organizationId: string,
  taskId: string
): Promise<FollowUpTaskRecord | null> {
  const rows = await executor
    .select()
    .from(followUpTasks)
    .where(
      and(
        eq(followUpTasks.organizationId, organizationId),
        eq(followUpTasks.id, taskId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function findTaskByIdForUpdate(
  executor: DbExecutor,
  organizationId: string,
  taskId: string
): Promise<FollowUpTaskRecord | null> {
  const rows = await executor
    .select()
    .from(followUpTasks)
    .where(
      and(
        eq(followUpTasks.organizationId, organizationId),
        eq(followUpTasks.id, taskId)
      )
    )
    .for("update")
    .limit(1);
  return rows[0] ?? null;
}

export async function listTasksPaginated(
  db: Database,
  organizationId: string,
  filters: ListTasksQuery,
  currentUserId: string
): Promise<{ items: FollowUpTaskRecord[]; total: number }> {
  const conditions: SQL[] = [eq(followUpTasks.organizationId, organizationId)];
  const now = new Date();

  if (filters.status) {
    conditions.push(eq(followUpTasks.status, filters.status));
  }
  if (filters.priority) {
    conditions.push(eq(followUpTasks.priority, filters.priority));
  }
  if (filters.assignedToMe) {
    conditions.push(eq(followUpTasks.assignedUserId, currentUserId));
  } else if (filters.assignedUserId) {
    conditions.push(eq(followUpTasks.assignedUserId, filters.assignedUserId));
  }
  if (filters.contactId) {
    conditions.push(eq(followUpTasks.contactId, filters.contactId));
  }
  if (filters.leadId) {
    conditions.push(eq(followUpTasks.leadId, filters.leadId));
  }
  if (filters.source) {
    conditions.push(eq(followUpTasks.source, filters.source));
  }
  if (filters.dueFrom) {
    conditions.push(gte(followUpTasks.dueAt, filters.dueFrom));
  }
  if (filters.dueTo) {
    conditions.push(lte(followUpTasks.dueAt, filters.dueTo));
  }
  if (filters.overdue) {
    conditions.push(inArray(followUpTasks.status, ["pending", "in_progress"]));
    conditions.push(lte(followUpTasks.dueAt, now));
  }
  if (filters.upcoming) {
    conditions.push(inArray(followUpTasks.status, ["pending", "in_progress"]));
    conditions.push(gte(followUpTasks.dueAt, now));
  }
  if (filters.search) {
    const pattern = `%${filters.search}%`;
    const searchCond = or(
      ilike(followUpTasks.title, pattern),
      ilike(followUpTasks.description, pattern)
    );
    if (searchCond) {
      conditions.push(searchCond);
    }
  }

  const whereClause = and(...conditions);
  const offset = (filters.page - 1) * filters.limit;

  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(followUpTasks)
      .where(whereClause)
      .orderBy(asc(followUpTasks.dueAt), asc(followUpTasks.id))
      .limit(filters.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(followUpTasks)
      .where(whereClause),
  ]);

  return {
    items,
    total: countRows[0]?.count ?? 0,
  };
}

