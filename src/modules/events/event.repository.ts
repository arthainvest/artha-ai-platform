import { and, asc, eq, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { domainEvents } from "@/db/schema";
import type { DbExecutor } from "@/modules/audit/audit.service";

export type DomainEventRecord = typeof domainEvents.$inferSelect;

export async function insertDomainEvent(
  executor: DbExecutor,
  values: typeof domainEvents.$inferInsert
): Promise<DomainEventRecord> {
  const rows = await executor.insert(domainEvents).values(values).returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Failed to insert domain event");
  }
  return row;
}

/**
 * Atomically claims due or expired-lease domain events using
 * SELECT ... FOR UPDATE SKIP LOCKED inside a short transaction.
 */
export async function claimDueDomainEvents(
  db: Database,
  params: {
    batchSize: number;
    leaseDurationMs: number;
    leaseToken: string;
  }
): Promise<DomainEventRecord[]> {
  const now = new Date();
  const leaseExpiresAt = new Date(now.getTime() + params.leaseDurationMs);

  return db.transaction(async (tx) => {
    const candidates = await tx
      .select({ id: domainEvents.id })
      .from(domainEvents)
      .where(
        or(
          and(
            or(
              eq(domainEvents.status, "pending"),
              eq(domainEvents.status, "retry_scheduled")
            ),
            lte(domainEvents.availableAt, now)
          ),
          and(
            eq(domainEvents.status, "processing"),
            lt(domainEvents.leaseExpiresAt, now)
          )
        )
      )
      .orderBy(asc(domainEvents.availableAt), asc(domainEvents.createdAt))
      .limit(params.batchSize)
      .for("update", { skipLocked: true });

    if (candidates.length === 0) {
      return [];
    }

    const ids = candidates.map((c) => c.id);
    const claimed = await tx
      .update(domainEvents)
      .set({
        status: "processing",
        leaseToken: params.leaseToken,
        leaseExpiresAt,
        attemptCount: sql`${domainEvents.attemptCount} + 1`,
        updatedAt: now,
      })
      .where(sql`${domainEvents.id} IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`)
      .returning();

    return claimed;
  });
}

/**
 * Fenced completion update: succeeds only if leaseToken still matches.
 */
export async function markDomainEventProcessed(
  db: Database,
  eventId: string,
  leaseToken: string
): Promise<boolean> {
  const now = new Date();
  const updated = await db
    .update(domainEvents)
    .set({
      status: "processed",
      processedAt: now,
      leaseToken: null,
      leaseExpiresAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(domainEvents.id, eventId),
        eq(domainEvents.leaseToken, leaseToken),
        eq(domainEvents.status, "processing")
      )
    )
    .returning({ id: domainEvents.id });

  return updated.length > 0;
}

export async function scheduleDomainEventRetry(
  db: Database,
  eventId: string,
  leaseToken: string,
  nextAvailableAt: Date,
  errorCode: string
): Promise<boolean> {
  const now = new Date();
  const updated = await db
    .update(domainEvents)
    .set({
      status: "retry_scheduled",
      availableAt: nextAvailableAt,
      leaseToken: null,
      leaseExpiresAt: null,
      lastErrorCode: errorCode,
      updatedAt: now,
    })
    .where(
      and(
        eq(domainEvents.id, eventId),
        eq(domainEvents.leaseToken, leaseToken),
        eq(domainEvents.status, "processing")
      )
    )
    .returning({ id: domainEvents.id });

  return updated.length > 0;
}

export async function markDomainEventFailed(
  db: Database,
  eventId: string,
  leaseToken: string,
  errorCode: string,
  deadLetter = false
): Promise<boolean> {
  const now = new Date();
  const updated = await db
    .update(domainEvents)
    .set({
      status: deadLetter ? "dead_letter" : "failed",
      leaseToken: null,
      leaseExpiresAt: null,
      lastErrorCode: errorCode,
      updatedAt: now,
    })
    .where(
      and(
        eq(domainEvents.id, eventId),
        or(
          eq(domainEvents.leaseToken, leaseToken),
          isNull(domainEvents.leaseToken)
        )
      )
    )
    .returning({ id: domainEvents.id });

  return updated.length > 0;
}

