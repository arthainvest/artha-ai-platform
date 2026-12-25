import { randomUUID } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { getEnv } from "@/config/env";
import type { Database } from "@/db";
import { aiExecutionRuns } from "@/db/schema/security";
import {
  ConflictError,
  RateLimitError,
} from "@/modules/authorization/authorization.errors";

export interface AiExecutionLease {
  id: string;
  leaseToken: string;
}

/**
 * Acquires a durable execution lease in `ai_execution_runs` so concurrent
 * duplicate requests with the same idempotencyKey cannot invoke the external
 * AI provider twice, and enforces `AI_MAX_CONCURRENT_RUNS_PER_ORG`.
 */
export async function acquireAiExecutionLease(
  db: Database,
  input: {
    organizationId: string;
    conversationId: string;
    idempotencyKey: string;
    leaseDurationMs?: number;
  }
): Promise<{
  acquired: boolean;
  alreadyCompleted?: boolean;
  resultMessageId?: string | null;
  lease?: AiExecutionLease;
}> {
  const env = getEnv();
  const now = new Date();
  const leaseToken = randomUUID();
  const leaseExpiresAt = new Date(
    now.getTime() + (input.leaseDurationMs ?? 60_000)
  );

  // Enforce per-organization active AI concurrency cap
  const activeCountRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(aiExecutionRuns)
    .where(
      and(
        eq(aiExecutionRuns.organizationId, input.organizationId),
        eq(aiExecutionRuns.status, "running"),
        gt(aiExecutionRuns.leaseExpiresAt, now)
      )
    );
  if ((activeCountRows[0]?.count ?? 0) >= env.AI_MAX_CONCURRENT_RUNS_PER_ORG) {
    throw new RateLimitError(
      15,
      "Organization concurrent AI execution limit reached"
    );
  }

  const inserted = await db
    .insert(aiExecutionRuns)
    .values({
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      idempotencyKey: input.idempotencyKey,
      status: "running",
      leaseToken,
      leaseExpiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [
        aiExecutionRuns.organizationId,
        aiExecutionRuns.conversationId,
        aiExecutionRuns.idempotencyKey,
      ],
    })
    .returning({ id: aiExecutionRuns.id, leaseToken: aiExecutionRuns.leaseToken });

  if (inserted[0]) {
    return { acquired: true, lease: inserted[0] };
  }

  const existing = await db
    .select()
    .from(aiExecutionRuns)
    .where(
      and(
        eq(aiExecutionRuns.organizationId, input.organizationId),
        eq(aiExecutionRuns.conversationId, input.conversationId),
        eq(aiExecutionRuns.idempotencyKey, input.idempotencyKey)
      )
    )
    .limit(1);

  const run = existing[0];
  if (!run) {
    throw new ConflictError("Concurrent AI execution conflict");
  }

  if (run.status === "completed") {
    return {
      acquired: false,
      alreadyCompleted: true,
      resultMessageId: run.resultMessageId,
    };
  }

  if (run.status === "running" && run.leaseExpiresAt.getTime() > now.getTime()) {
    throw new ConflictError(
      "AI processing for this idempotencyKey is already in progress"
    );
  }

  // Reclaim expired or failed lease atomically
  const reclaimed = await db
    .update(aiExecutionRuns)
    .set({
      status: "running",
      leaseToken,
      leaseExpiresAt,
      updatedAt: now,
    })
    .where(
      and(
        eq(aiExecutionRuns.id, run.id),
        eq(aiExecutionRuns.leaseToken, run.leaseToken)
      )
    )
    .returning({ id: aiExecutionRuns.id, leaseToken: aiExecutionRuns.leaseToken });

  if (!reclaimed[0]) {
    throw new ConflictError("Concurrent AI execution conflict");
  }

  return { acquired: true, lease: reclaimed[0] };
}

export async function completeAiExecutionLease(
  db: Database,
  lease: AiExecutionLease,
  result: {
    resultMessageId?: string | null;
    inputTokens?: number | null;
    outputTokens?: number | null;
  }
): Promise<void> {
  await db
    .update(aiExecutionRuns)
    .set({
      status: "completed",
      resultMessageId: result.resultMessageId ?? null,
      inputTokens: result.inputTokens ?? null,
      outputTokens: result.outputTokens ?? null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(aiExecutionRuns.id, lease.id),
        eq(aiExecutionRuns.leaseToken, lease.leaseToken)
      )
    );
}

export async function failAiExecutionLease(
  db: Database,
  lease: AiExecutionLease
): Promise<void> {
  await db
    .update(aiExecutionRuns)
    .set({
      status: "failed",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(aiExecutionRuns.id, lease.id),
        eq(aiExecutionRuns.leaseToken, lease.leaseToken)
      )
    );
}

