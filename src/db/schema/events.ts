import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { domainEventStatusEnum } from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const domainEvents = pgTable(
  "domain_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    aggregateType: text("aggregate_type").notNull(),
    aggregateId: text("aggregate_id").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    actorType: text("actor_type").notNull().default("user"),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    correlationId: text("correlation_id").notNull(),
    causationId: text("causation_id"),
    origin: text("origin").notNull().default("api"),
    chainDepth: integer("chain_depth").notNull().default(0),
    status: domainEventStatusEnum("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    availableAt: timestamp("available_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    leaseExpiresAt: timestamp("lease_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    leaseToken: text("lease_token"),
    processedAt: timestamp("processed_at", { withTimezone: true, mode: "date" }),
    lastErrorCode: text("last_error_code"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_domain_events_org_id").on(table.organizationId, table.id),
    check("chk_domain_events_chain_depth", sql`${table.chainDepth} >= 0`),
    index("idx_domain_events_claim").on(
      table.status,
      table.availableAt,
      table.leaseExpiresAt
    ),
    index("idx_domain_events_org_type_created").on(
      table.organizationId,
      table.eventType,
      table.createdAt
    ),
    index("idx_domain_events_org_correlation").on(
      table.organizationId,
      table.correlationId
    ),
  ]
);

