import { and, asc, count, desc, eq, isNull, lte, type SQL } from "drizzle-orm";
import type { Database } from "@/db";
import {
  automationActionRuns,
  automationRules,
  automationRuns,
} from "@/db/schema";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type {
  ListAutomationRulesQuery,
  ListAutomationRunsQuery,
} from "./automation.schemas";

export type AutomationRuleRecord = typeof automationRules.$inferSelect;
export type AutomationRunRecord = typeof automationRuns.$inferSelect;
export type AutomationActionRunRecord =
  typeof automationActionRuns.$inferSelect;

export async function findAutomationRuleById(
  executor: DbExecutor,
  organizationId: string,
  ruleId: string
): Promise<AutomationRuleRecord | null> {
  const rows = await executor
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.organizationId, organizationId),
        eq(automationRules.id, ruleId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function insertAutomationRule(
  executor: DbExecutor,
  values: typeof automationRules.$inferInsert
): Promise<AutomationRuleRecord> {
  const rows = await executor
    .insert(automationRules)
    .values(values)
    .returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Failed to insert automation rule");
  }
  return row;
}

export async function updateAutomationRuleById(
  executor: DbExecutor,
  organizationId: string,
  ruleId: string,
  patch: Partial<typeof automationRules.$inferInsert>
): Promise<AutomationRuleRecord | null> {
  const rows = await executor
    .update(automationRules)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(automationRules.organizationId, organizationId),
        eq(automationRules.id, ruleId)
      )
    )
    .returning();

  return rows[0] ?? null;
}

export async function countActiveAutomationRules(
  executor: DbExecutor,
  organizationId: string
): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(automationRules)
    .where(
      and(
        eq(automationRules.organizationId, organizationId),
        eq(automationRules.status, "active"),
        isNull(automationRules.archivedAt)
      )
    );
  return Number(rows[0]?.total ?? 0);
}

export async function listAutomationRulesPaginated(
  db: Database,
  organizationId: string,
  query: ListAutomationRulesQuery
): Promise<{ rows: AutomationRuleRecord[]; total: number }> {
  const conditions: SQL[] = [eq(automationRules.organizationId, organizationId)];

  if (!query.includeArchived) {
    conditions.push(isNull(automationRules.archivedAt));
  }
  if (query.status) {
    conditions.push(eq(automationRules.status, query.status));
  }
  if (query.triggerType) {
    conditions.push(eq(automationRules.triggerType, query.triggerType));
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countRes, rows] = await Promise.all([
    db.select({ total: count() }).from(automationRules).where(whereClause),
    db
      .select()
      .from(automationRules)
      .where(whereClause)
      .orderBy(desc(automationRules.createdAt), desc(automationRules.id))
      .limit(query.limit)
      .offset(offset),
  ]);

  return { rows, total: Number(countRes[0]?.total ?? 0) };
}

export async function findActiveEventRules(
  executor: DbExecutor,
  organizationId: string,
  triggerType: string
): Promise<AutomationRuleRecord[]> {
  return executor
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.organizationId, organizationId),
        eq(automationRules.status, "active"),
        eq(automationRules.triggerType, triggerType),
        isNull(automationRules.archivedAt)
      )
    )
    .orderBy(asc(automationRules.createdAt));
}

export async function findDueScheduledRules(
  db: Database,
  now: Date,
  limit: number
): Promise<AutomationRuleRecord[]> {
  return db
    .select()
    .from(automationRules)
    .where(
      and(
        eq(automationRules.status, "active"),
        eq(automationRules.triggerType, "scheduled"),
        isNull(automationRules.archivedAt),
        lte(automationRules.nextRunAt, now)
      )
    )
    .orderBy(asc(automationRules.nextRunAt))
    .limit(limit);
}

export async function findAutomationRunById(
  executor: DbExecutor,
  organizationId: string,
  runId: string
): Promise<AutomationRunRecord | null> {
  const rows = await executor
    .select()
    .from(automationRuns)
    .where(
      and(
        eq(automationRuns.organizationId, organizationId),
        eq(automationRuns.id, runId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function listAutomationRunsForRulePaginated(
  db: Database,
  organizationId: string,
  ruleId: string,
  query: ListAutomationRunsQuery
): Promise<{ rows: AutomationRunRecord[]; total: number }> {
  const conditions: SQL[] = [
    eq(automationRuns.organizationId, organizationId),
    eq(automationRuns.automationRuleId, ruleId),
  ];
  if (query.status) {
    conditions.push(eq(automationRuns.status, query.status));
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countRes, rows] = await Promise.all([
    db.select({ total: count() }).from(automationRuns).where(whereClause),
    db
      .select()
      .from(automationRuns)
      .where(whereClause)
      .orderBy(desc(automationRuns.createdAt), desc(automationRuns.id))
      .limit(query.limit)
      .offset(offset),
  ]);

  return { rows, total: Number(countRes[0]?.total ?? 0) };
}

export async function listActionRunsForRun(
  db: Database,
  organizationId: string,
  runId: string
): Promise<AutomationActionRunRecord[]> {
  return db
    .select()
    .from(automationActionRuns)
    .where(
      and(
        eq(automationActionRuns.organizationId, organizationId),
        eq(automationActionRuns.automationRunId, runId)
      )
    )
    .orderBy(asc(automationActionRuns.actionIndex));
}

