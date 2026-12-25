import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { priorityEnum } from "@/db/schema/enums";
import { followUpTasks } from "@/db/schema/tasks";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import { type DbExecutor, recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { findContactById } from "@/modules/contacts/contact.repository";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findLeadById } from "@/modules/leads/lead.repository";
import { findOrganizationMembership } from "@/modules/organizations/organization.repository";
import {
  cancelPendingRemindersForTask,
  scheduleTaskReminders,
} from "./task.reminders";
import {
  findTaskById,
  findTaskByIdForUpdate,
  listTasksPaginated,
  type FollowUpTaskRecord,
} from "./task.repository";
import {
  assignTaskSchema,
  cancelTaskSchema,
  completeTaskSchema,
  createTaskSchema,
  listTasksQuerySchema,
  rescheduleTaskSchema,
  updateTaskSchema,
  type TaskReminderType,
} from "./task.schemas";
import {
  assertValidTaskTransition,
  isTaskOverdue,
} from "./task.transitions";

export type { FollowUpTaskRecord };

export interface FollowUpTaskDto extends FollowUpTaskRecord {
  isOverdue: boolean;
}

function toTaskDto(task: FollowUpTaskRecord): FollowUpTaskDto {
  return {
    ...task,
    isOverdue: isTaskOverdue(task),
  };
}

export const createFollowUpTaskInternalSchema = z
  .object({
    organizationId: z.string().uuid(),
    contactId: z.string().uuid(),
    leadId: z.string().uuid().nullish(),
    assignedUserId: z.string().uuid().nullish(),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(2000).nullish(),
    dueAt: z.coerce.date(),
    priority: z.enum(priorityEnum.enumValues).default("medium"),
    source: z.enum(["manual", "automation", "ai_proposed"]).default("automation"),
    idempotencyKey: z.string().trim().min(1).max(200).nullish(),
    actorUserId: z.string().uuid().nullish(),
    reminderOffsets: z
      .array(z.enum(["24h_before", "1h_before", "at_due"]))
      .optional(),
  })
  .strict();

export type CreateFollowUpTaskInternalInput = z.input<
  typeof createFollowUpTaskInternalSchema
>;

/**
 * Reusable transactional follow-up task creation service shared by B7
 * automations and B8 task management APIs.
 */
export async function createFollowUpTaskInternal(
  executor: DbExecutor,
  rawInput: CreateFollowUpTaskInternalInput
): Promise<{ task: FollowUpTaskRecord; created: boolean }> {
  const parsed = createFollowUpTaskInternalSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }
  const input = parsed.data;

  if (input.idempotencyKey) {
    const existing = await executor
      .select()
      .from(followUpTasks)
      .where(
        and(
          eq(followUpTasks.organizationId, input.organizationId),
          eq(followUpTasks.idempotencyKey, input.idempotencyKey)
        )
      )
      .limit(1);
    if (existing[0]) {
      return { task: existing[0], created: false };
    }
  }

  const contact = await findContactById(
    executor,
    input.organizationId,
    input.contactId
  );
  if (!contact || contact.lifecycleStatus === "archived") {
    throw new NotFoundError("Contact not found in organization");
  }

  if (input.leadId) {
    const lead = await findLeadById(
      executor,
      input.organizationId,
      input.leadId
    );
    if (!lead || lead.archivedAt || lead.contactId !== contact.id) {
      throw new NotFoundError("Lead not found for contact in organization");
    }
  }

  if (input.assignedUserId) {
    const membership = await findOrganizationMembership(
      executor as Database,
      input.organizationId,
      input.assignedUserId
    );
    if (!membership || membership.status !== "active") {
      throw new ValidationError(
        "Task assignee must be an active organization member"
      );
    }
  }

  const now = new Date();
  let createdTask: FollowUpTaskRecord;

  if (input.idempotencyKey) {
    const inserted = await executor
      .insert(followUpTasks)
      .values({
        organizationId: input.organizationId,
        contactId: input.contactId,
        leadId: input.leadId ?? null,
        assignedUserId: input.assignedUserId ?? null,
        createdBy: input.actorUserId ?? null,
        title: input.title,
        description: input.description ?? null,
        dueAt: input.dueAt,
        status: "pending",
        priority: input.priority,
        source: input.source,
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({
        target: [followUpTasks.organizationId, followUpTasks.idempotencyKey],
        where: sql`${followUpTasks.idempotencyKey} IS NOT NULL`,
      })
      .returning();

    if (!inserted[0]) {
      const existing = await executor
        .select()
        .from(followUpTasks)
        .where(
          and(
            eq(followUpTasks.organizationId, input.organizationId),
            eq(followUpTasks.idempotencyKey, input.idempotencyKey)
          )
        )
        .limit(1);
      if (existing[0]) {
        return { task: existing[0], created: false };
      }
    }
    createdTask = inserted[0]!;
  } else {
    const rows = await executor
      .insert(followUpTasks)
      .values({
        organizationId: input.organizationId,
        contactId: input.contactId,
        leadId: input.leadId ?? null,
        assignedUserId: input.assignedUserId ?? null,
        createdBy: input.actorUserId ?? null,
        title: input.title,
        description: input.description ?? null,
        dueAt: input.dueAt,
        status: "pending",
        priority: input.priority,
        source: input.source,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    createdTask = rows[0]!;
  }

  await scheduleTaskReminders(executor, {
    organizationId: input.organizationId,
    taskId: createdTask.id,
    dueAt: createdTask.dueAt,
    offsets: input.reminderOffsets,
    actorUserId: input.actorUserId ?? null,
    now,
  });

  await recordAuditLog(executor, {
    organizationId: input.organizationId,
    actorUserId: input.actorUserId ?? null,
    action: "task_created",
    resourceType: "follow_up_task",
    resourceId: createdTask.id,
    metadata: {
      contactId: createdTask.contactId,
      leadId: createdTask.leadId,
      assignedUserId: createdTask.assignedUserId,
      source: createdTask.source,
      dueAt: createdTask.dueAt.toISOString(),
    },
  });

  await publishDomainEvent(executor, {
    organizationId: input.organizationId,
    eventType: "follow_up_task.created",
    aggregateType: "follow_up_task",
    aggregateId: createdTask.id,
    payload: {
      taskId: createdTask.id,
      contactId: createdTask.contactId,
      leadId: createdTask.leadId,
      assignedUserId: createdTask.assignedUserId,
      priority: createdTask.priority,
      source: createdTask.source,
      dueAt: createdTask.dueAt.toISOString(),
    },
    actorType: input.actorUserId ? "user" : "automation",
    actorUserId: input.actorUserId ?? null,
    origin: input.source === "automation" ? "automation" : "api",
  });

  return { task: createdTask, created: true };
}

export async function createTask(
  ctx: AuthorizedRequestContext,
  rawBody: unknown,
  db: Database = getDb()
): Promise<FollowUpTaskDto> {
  const parsed = createTaskSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const { task } = await db.transaction(async (tx) =>
    createFollowUpTaskInternal(tx, {
      organizationId: ctx.organization.id,
      contactId: parsed.data.contactId,
      leadId: parsed.data.leadId ?? null,
      assignedUserId: parsed.data.assignedUserId ?? null,
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      dueAt: parsed.data.dueAt,
      priority: parsed.data.priority,
      source: "manual",
      actorUserId: ctx.user.id,
      reminderOffsets: parsed.data.reminderOffsets,
    })
  );

  return toTaskDto(task);
}

export async function listTasks(
  ctx: AuthorizedRequestContext,
  rawQuery: unknown,
  db: Database = getDb()
): Promise<PaginatedResult<FollowUpTaskDto>> {
  const parsed = listTasksQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const { items, total } = await listTasksPaginated(
    db,
    ctx.organization.id,
    parsed.data,
    ctx.user.id
  );
  return {
    data: items.map(toTaskDto),
    pagination: buildPaginationMeta(parsed.data.page, parsed.data.limit, total),
  };
}

export async function getTaskById(
  ctx: AuthorizedRequestContext,
  taskId: string,
  db: Database = getDb()
): Promise<FollowUpTaskDto> {
  const idParsed = z.string().uuid().safeParse(taskId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid task ID");
  }

  const task = await findTaskById(db, ctx.organization.id, idParsed.data);
  if (!task) {
    throw new NotFoundError("Task not found");
  }
  return toTaskDto(task);
}

export async function updateTask(
  ctx: AuthorizedRequestContext,
  taskId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<FollowUpTaskDto> {
  const idParsed = z.string().uuid().safeParse(taskId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid task ID");
  }
  const parsed = updateTaskSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const updated = await db.transaction(async (tx) => {
    const existing = await findTaskByIdForUpdate(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!existing) {
      throw new NotFoundError("Task not found");
    }
    if (existing.status === "completed" || existing.status === "cancelled") {
      throw new ValidationError(
        `Cannot update a ${existing.status} follow-up task`
      );
    }
    if (parsed.data.status && parsed.data.status !== existing.status) {
      assertValidTaskTransition(existing.status, parsed.data.status);
    }

    const now = new Date();
    const rows = await tx
      .update(followUpTasks)
      .set({
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description }
          : {}),
        ...(parsed.data.priority !== undefined
          ? { priority: parsed.data.priority }
          : {}),
        ...(parsed.data.status !== undefined
          ? { status: parsed.data.status }
          : {}),
        updatedAt: now,
      })
      .where(
        and(
          eq(followUpTasks.organizationId, ctx.organization.id),
          eq(followUpTasks.id, existing.id)
        )
      )
      .returning();

    const saved = rows[0]!;
    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "task_updated",
      resourceType: "follow_up_task",
      resourceId: saved.id,
      metadata: {
        updatedFields: Object.keys(parsed.data),
      },
    });
    return saved;
  });

  return toTaskDto(updated);
}

export async function assignTask(
  ctx: AuthorizedRequestContext,
  taskId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<FollowUpTaskDto> {
  const idParsed = z.string().uuid().safeParse(taskId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid task ID");
  }
  const parsed = assignTaskSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  if (parsed.data.assignedUserId) {
    const membership = await findOrganizationMembership(
      db,
      ctx.organization.id,
      parsed.data.assignedUserId
    );
    if (!membership || membership.status !== "active") {
      throw new ValidationError(
        "Task assignee must be an active organization member"
      );
    }
  }

  const updated = await db.transaction(async (tx) => {
    const existing = await findTaskByIdForUpdate(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!existing) {
      throw new NotFoundError("Task not found");
    }
    if (existing.status === "completed" || existing.status === "cancelled") {
      throw new ValidationError(
        `Cannot reassign a ${existing.status} follow-up task`
      );
    }

    const isReassignment = Boolean(
      existing.assignedUserId &&
        parsed.data.assignedUserId &&
        existing.assignedUserId !== parsed.data.assignedUserId
    );
    const now = new Date();
    const rows = await tx
      .update(followUpTasks)
      .set({
        assignedUserId: parsed.data.assignedUserId,
        updatedAt: now,
      })
      .where(
        and(
          eq(followUpTasks.organizationId, ctx.organization.id),
          eq(followUpTasks.id, existing.id)
        )
      )
      .returning();

    const saved = rows[0]!;
    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: isReassignment ? "task_reassigned" : "task_assigned",
      resourceType: "follow_up_task",
      resourceId: saved.id,
      metadata: {
        previousAssigneeId: existing.assignedUserId,
        assignedUserId: saved.assignedUserId,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "follow_up_task.assigned",
      aggregateType: "follow_up_task",
      aggregateId: saved.id,
      payload: {
        taskId: saved.id,
        previousAssigneeId: existing.assignedUserId,
        assignedUserId: saved.assignedUserId,
        isReassignment,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return saved;
  });

  return toTaskDto(updated);
}

export async function completeTask(
  ctx: AuthorizedRequestContext,
  taskId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<FollowUpTaskDto> {
  const idParsed = z.string().uuid().safeParse(taskId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid task ID");
  }
  const parsed = completeTaskSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const updated = await db.transaction(async (tx) => {
    const existing = await findTaskByIdForUpdate(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!existing) {
      throw new NotFoundError("Task not found");
    }
    assertValidTaskTransition(existing.status, "completed");

    const now = new Date();
    const rows = await tx
      .update(followUpTasks)
      .set({
        status: "completed",
        completedAt: now,
        completedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(
        and(
          eq(followUpTasks.organizationId, ctx.organization.id),
          eq(followUpTasks.id, existing.id)
        )
      )
      .returning();

    const saved = rows[0]!;
    await cancelPendingRemindersForTask(tx, {
      organizationId: ctx.organization.id,
      taskId: saved.id,
      actorUserId: ctx.user.id,
      reason: "task_completed",
    });

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "task_completed",
      resourceType: "follow_up_task",
      resourceId: saved.id,
      metadata: {
        completedBy: ctx.user.id,
        hasNote: Boolean(parsed.data.note),
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "follow_up_task.completed",
      aggregateType: "follow_up_task",
      aggregateId: saved.id,
      payload: {
        taskId: saved.id,
        contactId: saved.contactId,
        leadId: saved.leadId,
        completedBy: ctx.user.id,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return saved;
  });

  return toTaskDto(updated);
}

export async function cancelTask(
  ctx: AuthorizedRequestContext,
  taskId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<FollowUpTaskDto> {
  const idParsed = z.string().uuid().safeParse(taskId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid task ID");
  }
  const parsed = cancelTaskSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const updated = await db.transaction(async (tx) => {
    const existing = await findTaskByIdForUpdate(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!existing) {
      throw new NotFoundError("Task not found");
    }
    assertValidTaskTransition(existing.status, "cancelled");

    const now = new Date();
    const rows = await tx
      .update(followUpTasks)
      .set({
        status: "cancelled",
        cancelledAt: now,
        cancellationReason: parsed.data.reason,
        updatedAt: now,
      })
      .where(
        and(
          eq(followUpTasks.organizationId, ctx.organization.id),
          eq(followUpTasks.id, existing.id)
        )
      )
      .returning();

    const saved = rows[0]!;
    await cancelPendingRemindersForTask(tx, {
      organizationId: ctx.organization.id,
      taskId: saved.id,
      actorUserId: ctx.user.id,
      reason: "task_cancelled",
    });

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "task_cancelled",
      resourceType: "follow_up_task",
      resourceId: saved.id,
      metadata: {
        reason: parsed.data.reason,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "follow_up_task.cancelled",
      aggregateType: "follow_up_task",
      aggregateId: saved.id,
      payload: {
        taskId: saved.id,
        contactId: saved.contactId,
        leadId: saved.leadId,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return saved;
  });

  return toTaskDto(updated);
}

export async function rescheduleTask(
  ctx: AuthorizedRequestContext,
  taskId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<FollowUpTaskDto> {
  const idParsed = z.string().uuid().safeParse(taskId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid task ID");
  }
  const parsed = rescheduleTaskSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const updated = await db.transaction(async (tx) => {
    const existing = await findTaskByIdForUpdate(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!existing) {
      throw new NotFoundError("Task not found");
    }
    if (existing.status === "completed" || existing.status === "cancelled") {
      throw new ValidationError(
        `Cannot reschedule a ${existing.status} follow-up task`
      );
    }

    const now = new Date();
    const rows = await tx
      .update(followUpTasks)
      .set({
        dueAt: parsed.data.dueAt,
        updatedAt: now,
      })
      .where(
        and(
          eq(followUpTasks.organizationId, ctx.organization.id),
          eq(followUpTasks.id, existing.id)
        )
      )
      .returning();

    const saved = rows[0]!;
    await cancelPendingRemindersForTask(tx, {
      organizationId: ctx.organization.id,
      taskId: saved.id,
      actorUserId: ctx.user.id,
      reason: "task_rescheduled",
    });

    await scheduleTaskReminders(tx, {
      organizationId: ctx.organization.id,
      taskId: saved.id,
      dueAt: saved.dueAt,
      offsets: parsed.data.reminderOffsets as TaskReminderType[] | undefined,
      actorUserId: ctx.user.id,
      now,
      scheduleVersion: `${saved.dueAt.getTime()}:${now.getTime()}`,
    });

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "task_rescheduled",
      resourceType: "follow_up_task",
      resourceId: saved.id,
      metadata: {
        previousDueAt: existing.dueAt.toISOString(),
        dueAt: saved.dueAt.toISOString(),
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "follow_up_task.rescheduled",
      aggregateType: "follow_up_task",
      aggregateId: saved.id,
      payload: {
        taskId: saved.id,
        previousDueAt: existing.dueAt.toISOString(),
        dueAt: saved.dueAt.toISOString(),
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return saved;
  });

  return toTaskDto(updated);
}
