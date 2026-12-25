import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  automationActionRunStatusEnum,
  automationRuleStatusEnum,
  automationRunStatusEnum,
} from "./enums";
import { domainEvents } from "./events";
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
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    actions: jsonb("actions")
      .$type<Record<string, unknown>[]>()
      .notNull()
      .default([]),
    status: automationRuleStatusEnum("status").notNull().default("draft"),
    version: integer("version").notNull().default(1),
    nextRunAt: timestamp("next_run_at", { withTimezone: true, mode: "date" }),
    lastScheduledAt: timestamp("last_scheduled_at", {
      withTimezone: true,
      mode: "date",
    }),
    archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedBy: uuid("updated_by").references(() => users.id, {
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
    check("chk_automation_rules_version_positive", sql`${table.version} >= 1`),
    index("idx_automation_rules_org_status_trigger").on(
      table.organizationId,
      table.status,
      table.triggerType
    ),
    index("idx_automation_rules_schedule_due")
      .on(table.status, table.nextRunAt)
      .where(sql`${table.nextRunAt} IS NOT NULL AND ${table.archivedAt} IS NULL`),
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
    ruleVersion: integer("rule_version").notNull().default(1),
    ruleSnapshot: jsonb("rule_snapshot")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    triggeringEventId: uuid("triggering_event_id").references(
      () => domainEvents.id,
      { onDelete: "set null" }
    ),
    status: automationRunStatusEnum("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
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
    nextRetryAt: timestamp("next_retry_at", {
      withTimezone: true,
      mode: "date",
    }),
    leaseExpiresAt: timestamp("lease_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    leaseToken: text("lease_token"),
    safeErrorCode: text("safe_error_code"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_automation_runs_org_id").on(table.organizationId, table.id),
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
    index("idx_automation_runs_retry_claim").on(
      table.status,
      table.nextRetryAt,
      table.leaseExpiresAt
    ),
  ]
);

export const automationActionRuns = pgTable(
  "automation_action_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationRunId: uuid("automation_run_id").notNull(),
    actionIndex: integer("action_index").notNull(),
    actionType: text("action_type").notNull(),
    actionIdempotencyKey: text("action_idempotency_key").notNull(),
    status: automationActionRunStatusEnum("status")
      .notNull()
      .default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "date",
    }),
    resultMetadata: jsonb("result_metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.automationRunId],
      foreignColumns: [automationRuns.organizationId, automationRuns.id],
      name: "fk_automation_action_runs_org_run",
    }).onDelete("cascade"),
    check(
      "chk_automation_action_runs_index_non_negative",
      sql`${table.actionIndex} >= 0`
    ),
    uniqueIndex("uq_automation_action_runs_run_idx").on(
      table.automationRunId,
      table.actionIndex
    ),
    uniqueIndex("uq_automation_action_runs_org_idempotency").on(
      table.organizationId,
      table.actionIdempotencyKey
    ),
  ]
);
