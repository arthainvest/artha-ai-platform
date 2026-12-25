import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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
import {
  communicationPurposeEnum,
  notificationChannelEnum,
  notificationDeliveryStatusEnum,
  notificationTypeEnum,
  priorityEnum,
} from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    notificationType: notificationTypeEnum("notification_type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    resourceType: text("resource_type"),
    resourceId: text("resource_id"),
    priority: priorityEnum("priority").notNull().default("medium"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    idempotencyKey: text("idempotency_key"),
    readAt: timestamp("read_at", { withTimezone: true, mode: "date" }),
    archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_notifications_org_idempotency")
      .on(table.organizationId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index("idx_notifications_org_recipient_created").on(
      table.organizationId,
      table.recipientUserId,
      table.createdAt
    ),
    index("idx_notifications_org_recipient_unread").on(
      table.organizationId,
      table.recipientUserId,
      table.readAt,
      table.archivedAt
    ),
  ]
);

export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    notificationType: notificationTypeEnum("notification_type").notNull(),
    channel: notificationChannelEnum("channel").notNull(),
    enabled: boolean("enabled").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_notification_prefs_org_user_type_channel").on(
      table.organizationId,
      table.userId,
      table.notificationType,
      table.channel
    ),
  ]
);

export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    notificationId: uuid("notification_id").references(() => notifications.id, {
      onDelete: "set null",
    }),
    recipientUserId: uuid("recipient_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    contactId: uuid("contact_id"),
    channel: notificationChannelEnum("channel").notNull(),
    purpose: communicationPurposeEnum("purpose").notNull().default("internal"),
    templateKey: text("template_key").notNull(),
    templateVersion: integer("template_version").notNull().default(1),
    status: notificationDeliveryStatusEnum("status")
      .notNull()
      .default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    idempotencyKey: text("idempotency_key").notNull(),
    provider: text("provider").notNull().default("disabled"),
    providerMessageId: text("provider_message_id"),
    suppressionReason: text("suppression_reason"),
    scheduledAt: timestamp("scheduled_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    nextRetryAt: timestamp("next_retry_at", {
      withTimezone: true,
      mode: "date",
    }),
    leaseToken: text("lease_token"),
    leaseExpiresAt: timestamp("lease_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" }),
    deliveredAt: timestamp("delivered_at", {
      withTimezone: true,
      mode: "date",
    }),
    safeErrorCode: text("safe_error_code"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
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
      name: "fk_notification_deliveries_org_contact",
    }).onDelete("cascade"),
    check(
      "chk_notification_deliveries_recipient",
      sql`((${table.recipientUserId} IS NOT NULL AND ${table.contactId} IS NULL) OR (${table.recipientUserId} IS NULL AND ${table.contactId} IS NOT NULL))`
    ),
    uniqueIndex("uq_notification_deliveries_org_idempotency").on(
      table.organizationId,
      table.idempotencyKey
    ),
    index("idx_notification_deliveries_claim").on(
      table.status,
      table.scheduledAt,
      table.nextRetryAt
    ),
    index("idx_notification_deliveries_org_created").on(
      table.organizationId,
      table.createdAt
    ),
  ]
);

