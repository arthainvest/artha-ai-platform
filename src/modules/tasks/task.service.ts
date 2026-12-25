import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { priorityEnum } from "@/db/schema/enums";
import { followUpTasks } from "@/db/schema/tasks";
import { type DbExecutor, recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { findContactById } from "@/modules/contacts/contact.repository";
import { findLeadById } from "@/modules/leads/lead.repository";
import { findOrganizationMembership } from "@/modules/organizations/organization.repository";
import type { Database } from "@/db";

export type FollowUpTaskRecord = typeof followUpTasks.$inferSelect;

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
    idempotencyKey: z.string().trim().min(1).max(200).nullish(),
    actorUserId: z.string().uuid().nullish(),
  })
  .strict();

export type CreateFollowUpTaskInternalInput = z.infer<
  typeof createFollowUpTaskInternalSchema
>;

/**
 * Minimal, reusable transactional follow-up task creation service for B7
 * automations and future B8 task management APIs.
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
  if (input.idempotencyKey) {
    const inserted = await executor
      .insert(followUpTasks)
      .values({
        organizationId: input.organizationId,
        contactId: input.contactId,
        leadId: input.leadId ?? null,
        assignedUserId: input.assignedUserId ?? null,
        title: input.title,
        description: input.description ?? null,
        dueAt: input.dueAt,
        status: "pending",
        priority: input.priority,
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

    const createdTask = inserted[0]!;
    await recordAuditLog(executor, {
      organizationId: input.organizationId,
      actorUserId: input.actorUserId ?? null,
      action: "automation_action_completed",
      resourceType: "follow_up_task",
      resourceId: createdTask.id,
      metadata: {
        actionType: "create_follow_up_task",
        contactId: createdTask.contactId,
        leadId: createdTask.leadId,
      },
    });
    return { task: createdTask, created: true };
  }

  const rows = await executor
    .insert(followUpTasks)
    .values({
      organizationId: input.organizationId,
      contactId: input.contactId,
      leadId: input.leadId ?? null,
      assignedUserId: input.assignedUserId ?? null,
      title: input.title,
      description: input.description ?? null,
      dueAt: input.dueAt,
      status: "pending",
      priority: input.priority,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const task = rows[0]!;
  return { task, created: true };
}

