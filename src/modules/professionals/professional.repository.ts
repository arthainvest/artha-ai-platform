import {
  and,
  asc,
  eq,
  ilike,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Database } from "@/db";
import { professionals } from "@/db/schema/brand-passport";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type { ListProfessionalsQuery } from "./professional.schemas";

export type ProfessionalRecord = typeof professionals.$inferSelect;

export async function findProfessionalById(
  executor: DbExecutor,
  organizationId: string,
  professionalId: string
): Promise<ProfessionalRecord | null> {
  const rows = await executor
    .select()
    .from(professionals)
    .where(
      and(
        eq(professionals.organizationId, organizationId),
        eq(professionals.id, professionalId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function findProfessionalByIdForUpdate(
  executor: DbExecutor,
  organizationId: string,
  professionalId: string
): Promise<ProfessionalRecord | null> {
  const rows = await executor
    .select()
    .from(professionals)
    .where(
      and(
        eq(professionals.organizationId, organizationId),
        eq(professionals.id, professionalId)
      )
    )
    .for("update")
    .limit(1);
  return rows[0] ?? null;
}

export async function listProfessionalsPaginated(
  db: Database,
  organizationId: string,
  filters: ListProfessionalsQuery
): Promise<{ items: ProfessionalRecord[]; total: number }> {
  const conditions: SQL[] = [eq(professionals.organizationId, organizationId)];
  if (filters.status) {
    conditions.push(eq(professionals.status, filters.status));
  }
  if (filters.vertical) {
    conditions.push(eq(professionals.vertical, filters.vertical));
  }
  if (filters.search) {
    const pattern = `%${filters.search}%`;
    const cond = or(
      ilike(professionals.displayName, pattern),
      ilike(professionals.professionalTitle, pattern)
    );
    if (cond) {
      conditions.push(cond);
    }
  }

  const whereClause = and(...conditions);
  const offset = (filters.page - 1) * filters.limit;

  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(professionals)
      .where(whereClause)
      .orderBy(asc(professionals.createdAt), asc(professionals.id))
      .limit(filters.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(professionals)
      .where(whereClause),
  ]);

  return {
    items,
    total: countRows[0]?.count ?? 0,
  };
}

