import {
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { automationRuleStatusEnum, automationRunStatusEnum } from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const automationRules = pgTable(
  "automation_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    triggerType: text("trigger_type").notNull(),
    triggerConfig: jsonb("trigger_config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    conditions: jsonb("conditions")
      .$type<Record<string, unknown>[]>()
      .notNull()
      .default([]),
    actions: jsonb("actions")
      .$type<Record<string, unknown>[]>()
      .notNull()
      .default([]),
    status: automationRuleStatusEnum("status").notNull().default("draft"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_automation_rules_org_id").on(table.organizationId, table.id),
    index("idx_automation_rules_org_status_trigger").on(
      table.organizationId,
      table.status,
      table.triggerType
    ),
  ]
);

export const automationRuns = pgTable(
  "automation_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationRuleId: uuid("automation_rule_id").notNull(),
    status: automationRunStatusEnum("status").notNull().default("pending"),
    triggerEvent: jsonb("trigger_event")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    idempotencyKey: text("idempotency_key").notNull(),
    executionContext: jsonb("execution_context")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "date",
    }),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.automationRuleId],
      foreignColumns: [automationRules.organizationId, automationRules.id],
      name: "fk_automation_runs_org_rule",
    }).onDelete("cascade"),
    uniqueIndex("uq_automation_runs_org_idempotency").on(
      table.organizationId,
      table.idempotencyKey
    ),
    index("idx_automation_runs_org_rule_status").on(
      table.organizationId,
      table.automationRuleId,
      table.status
    ),
  ]
);

