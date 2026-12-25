import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { contacts } from "./contacts";
import {
  priorityEnum,
  taskReminderStatusEnum,
  taskReminderTypeEnum,
  taskStatusEnum,
} from "./enums";
import { leads } from "./leads";
import { organizations } from "./organizations";
import { users } from "./users";

export const followUpTasks = pgTable(
  "follow_up_tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").notNull(),
    leadId: uuid("lead_id"),
    assignedUserId: uuid("assigned_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    description: text("description"),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "date" }).notNull(),
    status: taskStatusEnum("status").notNull().default("pending"),
    priority: priorityEnum("priority").notNull().default("medium"),
    source: text("source").notNull().default("manual"),
    idempotencyKey: text("idempotency_key"),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "date",
    }),
    completedBy: uuid("completed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    cancelledAt: timestamp("cancelled_at", {
      withTimezone: true,
      mode: "date",
    }),
    cancellationReason: text("cancellation_reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_follow_up_tasks_org_id").on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
      name: "fk_follow_up_tasks_org_contact",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.leadId],
      foreignColumns: [leads.organizationId, leads.id],
      name: "fk_follow_up_tasks_org_lead",
    }).onDelete("set null"),
    index("idx_follow_up_tasks_org_status_due").on(
      table.organizationId,
      table.status,
      table.dueAt
    ),
    index("idx_follow_up_tasks_org_assigned_due")
      .on(table.organizationId, table.assignedUserId, table.dueAt)
      .where(sql`${table.assignedUserId} IS NOT NULL`),
    index("idx_follow_up_tasks_org_contact").on(
      table.organizationId,
      table.contactId
    ),
    uniqueIndex("uq_follow_up_tasks_org_idempotency")
      .on(table.organizationId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
  ]
);

export const taskReminders = pgTable(
  "task_reminders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    reminderType: taskReminderTypeEnum("reminder_type").notNull(),
    scheduledAt: timestamp("scheduled_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    status: taskReminderStatusEnum("status").notNull().default("pending"),
    idempotencyKey: text("idempotency_key").notNull(),
    attemptCount: integer("attempt_count").notNull().default(0),
    nextRetryAt: timestamp("next_retry_at", {
      withTimezone: true,
      mode: "date",
    }),
    leaseToken: text("lease_token"),
    leaseExpiresAt: timestamp("lease_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    processedAt: timestamp("processed_at", {
      withTimezone: true,
      mode: "date",
    }),
    cancelledAt: timestamp("cancelled_at", {
      withTimezone: true,
      mode: "date",
    }),
    safeErrorCode: text("safe_error_code"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.taskId],
      foreignColumns: [followUpTasks.organizationId, followUpTasks.id],
      name: "fk_task_reminders_org_task",
    }).onDelete("cascade"),
    uniqueIndex("uq_task_reminders_org_idempotency").on(
      table.organizationId,
      table.idempotencyKey
    ),
    index("idx_task_reminders_org_task_status").on(
      table.organizationId,
      table.taskId,
      table.status
    ),
    index("idx_task_reminders_claim").on(
      table.status,
      table.scheduledAt,
      table.nextRetryAt
    ),
  ]
);

