import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { contacts } from "./contacts";
import { priorityEnum, taskStatusEnum } from "./enums";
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
    title: text("title").notNull(),
    description: text("description"),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "date" }).notNull(),
    status: taskStatusEnum("status").notNull().default("pending"),
    priority: priorityEnum("priority").notNull().default("medium"),
    idempotencyKey: text("idempotency_key"),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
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

