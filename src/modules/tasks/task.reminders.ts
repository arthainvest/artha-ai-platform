import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { followUpTasks, taskReminders } from "@/db/schema/tasks";
import { type DbExecutor, recordAuditLog } from "@/modules/audit/audit.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  findOrganizationById,
  findOrganizationMembership,
} from "@/modules/organizations/organization.repository";
import {
  DEFAULT_REMINDER_OFFSETS,
  type TaskReminderType,
} from "./task.schemas";

export type TaskReminderRecord = typeof taskReminders.$inferSelect;

const OFFSET_MS: Readonly<Record<TaskReminderType, number>> = {
  "24h_before": 24 * 60 * 60 * 1000,
  "1h_before": 60 * 60 * 1000,
  at_due: 0,
};

/**
 * Computes future-eligible reminder timestamps in UTC.
 * Past offsets are skipped to avoid historical reminder bursts, except `at_due`
 * when the due time is within a bounded 24-hour grace window.
 */
export function computeReminderSchedule(
  taskId: string,
  dueAt: Date,
  offsets: readonly TaskReminderType[] = DEFAULT_REMINDER_OFFSETS,
  now: Date = new Date(),
  scheduleVersion: string = String(dueAt.getTime())
): Array<{
  reminderType: TaskReminderType;
  scheduledAt: Date;
  idempotencyKey: string;
}> {
  const uniqueOffsets = Array.from(new Set(offsets));
  const result: Array<{
    reminderType: TaskReminderType;
    scheduledAt: Date;
    idempotencyKey: string;
  }> = [];

  const graceCutoffMs = now.getTime() - 24 * 60 * 60 * 1000;

  for (const reminderType of uniqueOffsets) {
    const scheduledAt = new Date(dueAt.getTime() - OFFSET_MS[reminderType]);
    if (scheduledAt.getTime() < now.getTime()) {
      if (reminderType !== "at_due" || scheduledAt.getTime() < graceCutoffMs) {
        continue;
      }
    }
    result.push({
      reminderType,
      scheduledAt,
      idempotencyKey: `task:${taskId}:v:${scheduleVersion}:${reminderType}`,
    });
  }

  return result;
}

export async function scheduleTaskReminders(
  executor: DbExecutor,
  input: {
    organizationId: string;
    taskId: string;
    dueAt: Date;
    offsets?: readonly TaskReminderType[];
    actorUserId?: string | null;
    now?: Date;
    scheduleVersion?: string;
  }
): Promise<number> {
  const now = input.now ?? new Date();
  const entries = computeReminderSchedule(
    input.taskId,
    input.dueAt,
    input.offsets ?? DEFAULT_REMINDER_OFFSETS,
    now,
    input.scheduleVersion ?? String(input.dueAt.getTime())
  );

  if (entries.length === 0) {
    return 0;
  }

  const inserted = await executor
    .insert(taskReminders)
    .values(
      entries.map((entry) => ({
        organizationId: input.organizationId,
        taskId: input.taskId,
        reminderType: entry.reminderType,
        scheduledAt: entry.scheduledAt,
        status: "pending" as const,
        idempotencyKey: entry.idempotencyKey,
        attemptCount: 0,
        createdAt: now,
        updatedAt: now,
      }))
    )
    .onConflictDoNothing({
      target: [taskReminders.organizationId, taskReminders.idempotencyKey],
    })
    .returning({ id: taskReminders.id });

  if (inserted.length > 0) {
    await recordAuditLog(executor, {
      organizationId: input.organizationId,
      actorUserId: input.actorUserId ?? null,
      action: "reminder_scheduled",
      resourceType: "task_reminder",
      resourceId: input.taskId,
      metadata: {
        taskId: input.taskId,
        scheduledCount: inserted.length,
        dueAt: input.dueAt.toISOString(),
      },
    });
  }

  return inserted.length;
}

export async function cancelPendingRemindersForTask(
  executor: DbExecutor,
  input: {
    organizationId: string;
    taskId: string;
    actorUserId?: string | null;
    reason: string;
  }
): Promise<number> {
  const now = new Date();
  const cancelled = await executor
    .update(taskReminders)
    .set({
      status: "cancelled",
      cancelledAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(taskReminders.organizationId, input.organizationId),
        eq(taskReminders.taskId, input.taskId),
        inArray(taskReminders.status, ["pending", "processing"])
      )
    )
    .returning({ id: taskReminders.id });

  if (cancelled.length > 0) {
    await recordAuditLog(executor, {
      organizationId: input.organizationId,
      actorUserId: input.actorUserId ?? null,
      action: "reminder_cancelled",
      resourceType: "task_reminder",
      resourceId: input.taskId,
      metadata: {
        taskId: input.taskId,
        cancelledCount: cancelled.length,
        reason: input.reason,
      },
    });
  }

  return cancelled.length;
}

export async function claimDueTaskReminders(
  db: Database,
  options: {
    batchSize: number;
    leaseDurationMs: number;
    leaseToken: string;
    now?: Date;
  }
): Promise<TaskReminderRecord[]> {
  const now = options.now ?? new Date();
  const leaseExpiresAt = new Date(now.getTime() + options.leaseDurationMs);

  return db.transaction(async (tx) => {
    const claimed = await tx.execute<TaskReminderRecord>(sql`
      WITH due AS (
        SELECT id
        FROM task_reminders
        WHERE (
          (status = 'pending' AND scheduled_at <= ${now} AND (next_retry_at IS NULL OR next_retry_at <= ${now}))
          OR (status = 'processing' AND lease_expires_at IS NOT NULL AND lease_expires_at < ${now})
        )
        ORDER BY scheduled_at ASC, id ASC
        LIMIT ${options.batchSize}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE task_reminders r
      SET
        status = 'processing',
        lease_token = ${options.leaseToken},
        lease_expires_at = ${leaseExpiresAt},
        attempt_count = r.attempt_count + 1,
        updated_at = ${now}
      FROM due
      WHERE r.id = due.id
      RETURNING
        r.id,
        r.organization_id AS "organizationId",
        r.task_id AS "taskId",
        r.reminder_type AS "reminderType",
        r.scheduled_at AS "scheduledAt",
        r.status,
        r.idempotency_key AS "idempotencyKey",
        r.attempt_count AS "attemptCount",
        r.next_retry_at AS "nextRetryAt",
        r.lease_token AS "leaseToken",
        r.lease_expires_at AS "leaseExpiresAt",
        r.processed_at AS "processedAt",
        r.cancelled_at AS "cancelledAt",
        r.safe_error_code AS "safeErrorCode",
        r.created_at AS "createdAt",
        r.updated_at AS "updatedAt"
    `);

    return Array.from(claimed);
  });
}

export async function markTaskReminderProcessed(
  executor: DbExecutor,
  reminderId: string,
  leaseToken: string
): Promise<boolean> {
  const now = new Date();
  const updated = await executor
    .update(taskReminders)
    .set({
      status: "processed",
      processedAt: now,
      leaseToken: null,
      leaseExpiresAt: null,
      safeErrorCode: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(taskReminders.id, reminderId),
        eq(taskReminders.leaseToken, leaseToken),
        eq(taskReminders.status, "processing")
      )
    )
    .returning({ id: taskReminders.id });
  return updated.length > 0;
}

export async function markTaskReminderCancelled(
  executor: DbExecutor,
  reminderId: string,
  leaseToken: string,
  safeErrorCode?: string
): Promise<boolean> {
  const now = new Date();
  const updated = await executor
    .update(taskReminders)
    .set({
      status: "cancelled",
      cancelledAt: now,
      leaseToken: null,
      leaseExpiresAt: null,
      safeErrorCode: safeErrorCode ?? null,
      updatedAt: now,
    })
    .where(
      and(
        eq(taskReminders.id, reminderId),
        eq(taskReminders.leaseToken, leaseToken),
        eq(taskReminders.status, "processing")
      )
    )
    .returning({ id: taskReminders.id });
  return updated.length > 0;
}

export async function scheduleTaskReminderRetry(
  executor: DbExecutor,
  reminderId: string,
  leaseToken: string,
  nextRetryAt: Date,
  safeErrorCode: string
): Promise<boolean> {
  const now = new Date();
  const updated = await executor
    .update(taskReminders)
    .set({
      status: "pending",
      nextRetryAt,
      leaseToken: null,
      leaseExpiresAt: null,
      safeErrorCode,
      updatedAt: now,
    })
    .where(
      and(
        eq(taskReminders.id, reminderId),
        eq(taskReminders.leaseToken, leaseToken),
        eq(taskReminders.status, "processing")
      )
    )
    .returning({ id: taskReminders.id });
  return updated.length > 0;
}

export async function markTaskReminderFailed(
  executor: DbExecutor,
  reminderId: string,
  leaseToken: string,
  safeErrorCode: string
): Promise<boolean> {
  const now = new Date();
  const updated = await executor
    .update(taskReminders)
    .set({
      status: "failed",
      leaseToken: null,
      leaseExpiresAt: null,
      safeErrorCode,
      updatedAt: now,
    })
    .where(
      and(
        eq(taskReminders.id, reminderId),
        eq(taskReminders.leaseToken, leaseToken),
        eq(taskReminders.status, "processing")
      )
    )
    .returning({ id: taskReminders.id });
  return updated.length > 0;
}

export interface CreateReminderNotificationInput {
  organizationId: string;
  recipientUserId: string;
  notificationType: "task_due_soon" | "task_due" | "task_overdue";
  title: string;
  body: string;
  resourceType: "follow_up_task";
  resourceId: string;
  priority: "low" | "medium" | "high" | "urgent";
  idempotencyKey: string;
  metadata: Record<string, unknown>;
}

/**
 * Processes a claimed reminder: rechecks organization, task status, and active
 * assignee membership before creating a notification and publishing
 * `follow_up_task.due`.
 */
export async function processClaimedTaskReminder(
  db: Database,
  reminder: TaskReminderRecord,
  leaseToken: string,
  createNotificationFn: (
    executor: DbExecutor,
    input: CreateReminderNotificationInput
  ) => Promise<unknown>
): Promise<"processed" | "cancelled"> {
  const org = await findOrganizationById(db, reminder.organizationId);
  if (!org || org.status !== "active") {
    await markTaskReminderCancelled(db, reminder.id, leaseToken, "ORG_INACTIVE");
    return "cancelled";
  }

  const taskRows = await db
    .select()
    .from(followUpTasks)
    .where(
      and(
        eq(followUpTasks.organizationId, reminder.organizationId),
        eq(followUpTasks.id, reminder.taskId)
      )
    )
    .limit(1);

  const task = taskRows[0];
  if (
    !task ||
    task.status === "completed" ||
    task.status === "cancelled" ||
    !task.assignedUserId
  ) {
    await markTaskReminderCancelled(
      db,
      reminder.id,
      leaseToken,
      "TASK_INELIGIBLE"
    );
    return "cancelled";
  }

  const membership = await findOrganizationMembership(
    db,
    reminder.organizationId,
    task.assignedUserId
  );
  if (!membership || membership.status !== "active") {
    await markTaskReminderCancelled(
      db,
      reminder.id,
      leaseToken,
      "RECIPIENT_INACTIVE"
    );
    return "cancelled";
  }

  const now = new Date();
  const isOverdue =
    reminder.reminderType === "at_due" &&
    now.getTime() - task.dueAt.getTime() > 60 * 60 * 1000;

  const notificationType = isOverdue
    ? "task_overdue"
    : reminder.reminderType === "at_due"
      ? "task_due"
      : "task_due_soon";

  await db.transaction(async (tx) => {
    await createNotificationFn(tx, {
      organizationId: reminder.organizationId,
      recipientUserId: task.assignedUserId!,
      notificationType,
      title:
        notificationType === "task_overdue"
          ? `Overdue follow-up task: ${task.title}`
          : notificationType === "task_due"
            ? `Follow-up task due now: ${task.title}`
            : `Upcoming follow-up task: ${task.title}`,
      body: `Task "${task.title}" is scheduled for ${task.dueAt.toISOString()}.`,
      resourceType: "follow_up_task",
      resourceId: task.id,
      priority: task.priority,
      idempotencyKey: `reminder:${reminder.id}`,
      metadata: {
        taskId: task.id,
        reminderId: reminder.id,
        reminderType: reminder.reminderType,
        dueAt: task.dueAt.toISOString(),
      },
    });

    await publishDomainEvent(tx, {
      organizationId: reminder.organizationId,
      eventType: "follow_up_task.due",
      aggregateType: "follow_up_task",
      aggregateId: task.id,
      payload: {
        taskId: task.id,
        reminderId: reminder.id,
        reminderType: reminder.reminderType,
        assignedUserId: task.assignedUserId,
        dueAt: task.dueAt.toISOString(),
      },
      actorType: "system",
      actorUserId: null,
      origin: "scheduler",
      chainDepth: 0,
    });

    await markTaskReminderProcessed(tx, reminder.id, leaseToken);
  });

  return "processed";
}

