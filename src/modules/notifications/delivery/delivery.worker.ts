import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { getEnv } from "@/config/env";
import { closeDb, getDb, type Database } from "@/db";
import {
  claimDueTaskReminders,
  markTaskReminderFailed,
  processClaimedTaskReminder,
  scheduleTaskReminderRetry,
} from "@/modules/tasks/task.reminders";
import { createInternalNotification } from "../notification.service";
import { claimDueNotificationDeliveries } from "./delivery.repository";
import { computeDeliveryRetryDelayMs } from "./delivery.retry";
import { processClaimedNotificationDelivery } from "./delivery.service";

export interface NotificationWorkerCycleResult {
  remindersClaimed: number;
  remindersProcessed: number;
  remindersCancelled: number;
  remindersRetried: number;
  remindersFailed: number;
  deliveriesClaimed: number;
  deliveriesAccepted: number;
  deliveriesSuppressed: number;
  deliveriesRetried: number;
  deliveriesFailed: number;
  deliveriesUnknown: number;
}

/**
 * Executes one bounded worker cycle for due task reminders and notification
 * deliveries using SKIP LOCKED and fenced lease tokens.
 */
export async function runNotificationWorkerOnce(
  db: Database = getDb()
): Promise<NotificationWorkerCycleResult> {
  const env = getEnv();
  const leaseToken = randomUUID();

  const reminders = await claimDueTaskReminders(db, {
    batchSize: env.NOTIFICATION_WORKER_BATCH_SIZE,
    leaseDurationMs: env.NOTIFICATION_LEASE_DURATION_MS,
    leaseToken,
  });

  let remindersProcessed = 0;
  let remindersCancelled = 0;
  let remindersRetried = 0;
  let remindersFailed = 0;

  const concurrency = Math.max(1, env.NOTIFICATION_WORKER_CONCURRENCY);
  for (let i = 0; i < reminders.length; i += concurrency) {
    const slice = reminders.slice(i, i + concurrency);
    await Promise.all(
      slice.map(async (reminder) => {
        try {
          const outcome = await processClaimedTaskReminder(
            db,
            reminder,
            leaseToken,
            createInternalNotification
          );
          if (outcome === "processed") {
            remindersProcessed++;
          } else {
            remindersCancelled++;
          }
        } catch {
          if (reminder.attemptCount < env.NOTIFICATION_MAX_ATTEMPTS) {
            const delayMs = computeDeliveryRetryDelayMs(
              reminder.attemptCount,
              env.NOTIFICATION_RETRY_BASE_MS,
              env.NOTIFICATION_RETRY_MAX_MS
            );
            await scheduleTaskReminderRetry(
              db,
              reminder.id,
              leaseToken,
              new Date(Date.now() + delayMs),
              "REMINDER_PROCESSING_FAILED"
            );
            remindersRetried++;
          } else {
            await markTaskReminderFailed(
              db,
              reminder.id,
              leaseToken,
              "MAX_ATTEMPTS_EXCEEDED"
            );
            remindersFailed++;
          }
        }
      })
    );
  }

  const deliveries = await claimDueNotificationDeliveries(db, {
    batchSize: env.NOTIFICATION_WORKER_BATCH_SIZE,
    leaseDurationMs: env.NOTIFICATION_LEASE_DURATION_MS,
    leaseToken,
  });

  let deliveriesAccepted = 0;
  let deliveriesSuppressed = 0;
  let deliveriesRetried = 0;
  let deliveriesFailed = 0;
  let deliveriesUnknown = 0;

  for (let i = 0; i < deliveries.length; i += concurrency) {
    const slice = deliveries.slice(i, i + concurrency);
    await Promise.all(
      slice.map(async (delivery) => {
        const outcome = await processClaimedNotificationDelivery(
          db,
          delivery,
          leaseToken
        );
        if (outcome === "provider_accepted") deliveriesAccepted++;
        else if (outcome === "suppressed") deliveriesSuppressed++;
        else if (outcome === "retry_scheduled") deliveriesRetried++;
        else if (outcome === "delivery_unknown") deliveriesUnknown++;
        else deliveriesFailed++;
      })
    );
  }

  return {
    remindersClaimed: reminders.length,
    remindersProcessed,
    remindersCancelled,
    remindersRetried,
    remindersFailed,
    deliveriesClaimed: deliveries.length,
    deliveriesAccepted,
    deliveriesSuppressed,
    deliveriesRetried,
    deliveriesFailed,
    deliveriesUnknown,
  };
}

async function runCli(): Promise<void> {
  const runOnce = process.argv.includes("--once");
  const env = getEnv();
  const db = getDb();

  if (runOnce) {
    const result = await runNotificationWorkerOnce(db);
    console.log("Notification worker cycle complete:", JSON.stringify(result));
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
    `Notification worker started (poll=${env.NOTIFICATION_POLL_INTERVAL_MS}ms, batch=${env.NOTIFICATION_WORKER_BATCH_SIZE})`
  );

  while (!stopping) {
    try {
      await runNotificationWorkerOnce(db);
    } catch (error) {
      console.error(
        "Notification worker cycle error:",
        error instanceof Error ? error.message : "Unknown error"
      );
    }
    if (!stopping) {
      await new Promise((resolve) =>
        setTimeout(resolve, env.NOTIFICATION_POLL_INTERVAL_MS)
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
      "Notification worker fatal error:",
      error instanceof Error ? error.message : "Unknown error"
    );
    await closeDb().catch(() => undefined);
    process.exitCode = 1;
  });
}

