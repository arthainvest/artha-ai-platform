import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { getEnv } from "@/config/env";
import { closeDb, getDb, type Database } from "@/db";
import {
  claimDueDomainEvents,
  markDomainEventFailed,
  markDomainEventProcessed,
  scheduleDomainEventRetry,
} from "@/modules/events/event.repository";
import { processClaimedDomainEvent } from "./workflow.executor";
import { computeRetryDelayMs } from "./workflow.retry";
import { enqueueDueScheduledRules } from "./workflow.scheduler";

export interface WorkerCycleResult {
  scheduledEnqueued: number;
  eventsClaimed: number;
  eventsProcessed: number;
  eventsRetried: number;
  eventsFailed: number;
}

/**
 * Executes a single bounded worker cycle: enqueues due scheduled rules,
 * claims available domain events with SKIP LOCKED + lease fencing, and
 * executes matching automation workflows.
 */
export async function runAutomationWorkerOnce(
  db: Database = getDb()
): Promise<WorkerCycleResult> {
  const env = getEnv();
  const leaseToken = randomUUID();

  const scheduledEnqueued = await enqueueDueScheduledRules(
    db,
    env.AUTOMATION_WORKER_BATCH_SIZE
  );

  const claimedEvents = await claimDueDomainEvents(db, {
    batchSize: env.AUTOMATION_WORKER_BATCH_SIZE,
    leaseDurationMs: env.AUTOMATION_LEASE_DURATION_MS,
    leaseToken,
  });

  let eventsProcessed = 0;
  let eventsRetried = 0;
  let eventsFailed = 0;

  const concurrency = Math.max(1, env.AUTOMATION_WORKER_CONCURRENCY);
  for (let i = 0; i < claimedEvents.length; i += concurrency) {
    const slice = claimedEvents.slice(i, i + concurrency);
    await Promise.all(
      slice.map(async (event) => {
        try {
          await processClaimedDomainEvent(db, event);
          const ok = await markDomainEventProcessed(db, event.id, leaseToken);
          if (ok) {
            eventsProcessed++;
          }
        } catch {
          if (event.attemptCount < env.AUTOMATION_MAX_ATTEMPTS) {
            const delayMs = computeRetryDelayMs(
              event.attemptCount,
              env.AUTOMATION_RETRY_BASE_MS,
              env.AUTOMATION_RETRY_MAX_MS
            );
            await scheduleDomainEventRetry(
              db,
              event.id,
              leaseToken,
              new Date(Date.now() + delayMs),
              "EVENT_PROCESSING_FAILED"
            );
            eventsRetried++;
          } else {
            await markDomainEventFailed(
              db,
              event.id,
              leaseToken,
              "MAX_ATTEMPTS_EXCEEDED",
              true
            );
            eventsFailed++;
          }
        }
      })
    );
  }

  return {
    scheduledEnqueued,
    eventsClaimed: claimedEvents.length,
    eventsProcessed,
    eventsRetried,
    eventsFailed,
  };
}

async function runCli(): Promise<void> {
  const runOnce = process.argv.includes("--once");
  const env = getEnv();
  const db = getDb();

  if (runOnce) {
    const result = await runAutomationWorkerOnce(db);
    console.log("Automation worker cycle complete:", JSON.stringify(result));
    await closeDb();
    return;
  }

  let stopping = false;
  const shutdown = () => {
    stopping = true;
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  console.log(
    `Automation worker started (poll=${env.AUTOMATION_POLL_INTERVAL_MS}ms, batch=${env.AUTOMATION_WORKER_BATCH_SIZE})`
  );

  while (!stopping) {
    try {
      await runAutomationWorkerOnce(db);
    } catch (error) {
      console.error(
        "Automation worker cycle error:",
        error instanceof Error ? error.message : "Unknown error"
      );
    }
    if (!stopping) {
      await new Promise((resolve) =>
        setTimeout(resolve, env.AUTOMATION_POLL_INTERVAL_MS)
      );
    }
  }

  await closeDb();
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  runCli().catch(async (error) => {
    console.error(
      "Automation worker fatal error:",
      error instanceof Error ? error.message : "Unknown error"
    );
    await closeDb().catch(() => undefined);
    process.exitCode = 1;
  });
}

