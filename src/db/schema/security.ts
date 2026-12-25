import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { contacts } from "./contacts";
import { conversations } from "./conversations";
import { organizations } from "./organizations";

export const rateLimits = pgTable(
  "rate_limits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bucketKey: text("bucket_key").notNull(),
    category: text("category").notNull(),
    windowStart: timestamp("window_start", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    windowEndsAt: timestamp("window_ends_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    requestCount: integer("request_count").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rate_limits_bucket_key").on(table.bucketKey),
    index("idx_rate_limits_window_ends").on(table.windowEndsAt),
  ]
);

export const processedWebhookEvents = pgTable(
  "processed_webhook_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    processedAt: timestamp("processed_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_processed_webhook_events_provider_event").on(
      table.provider,
      table.eventId
    ),
  ]
);

export const aiExecutionRuns = pgTable(
  "ai_execution_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("running"),
    leaseToken: text("lease_token").notNull(),
    leaseExpiresAt: timestamp("lease_expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    resultMessageId: uuid("result_message_id"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.conversationId],
      foreignColumns: [conversations.organizationId, conversations.id],
      name: "fk_ai_execution_runs_org_conv",
    }).onDelete("cascade"),
    uniqueIndex("uq_ai_execution_runs_org_conv_key").on(
      table.organizationId,
      table.conversationId,
      table.idempotencyKey
    ),
    index("idx_ai_execution_runs_org_status").on(
      table.organizationId,
      table.status,
      table.leaseExpiresAt
    ),
  ]
);

export const widgetConfigs = pgTable(
  "widget_configs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    publicId: text("public_id").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    allowedOrigins: jsonb("allowed_origins")
      .$type<string[]>()
      .notNull()
      .default([]),
    welcomeMessage: text("welcome_message"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_widget_configs_org").on(table.organizationId),
    uniqueIndex("uq_widget_configs_public_id").on(table.publicId),
  ]
);

export const widgetSessions = pgTable(
  "widget_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    widgetConfigId: uuid("widget_config_id")
      .notNull()
      .references(() => widgetConfigs.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").notNull(),
    conversationId: uuid("conversation_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    origin: text("origin"),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    lastActiveAt: timestamp("last_active_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
      name: "fk_widget_sessions_org_contact",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.conversationId],
      foreignColumns: [conversations.organizationId, conversations.id],
      name: "fk_widget_sessions_org_conv",
    }).onDelete("cascade"),
    uniqueIndex("uq_widget_sessions_token_hash").on(table.tokenHash),
    index("idx_widget_sessions_org_expires").on(
      table.organizationId,
      table.expiresAt
    ),
  ]
);

