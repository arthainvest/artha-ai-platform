import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { contactLifecycleStatusEnum } from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    firstName: text("first_name"),
    lastName: text("last_name"),
    email: text("email"),
    phone: text("phone"),
    source: text("source").notNull().default("manual"),
    lifecycleStatus: contactLifecycleStatusEnum("lifecycle_status")
      .notNull()
      .default("prospect"),
    assignedUserId: uuid("assigned_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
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
    unique("uq_contacts_org_id").on(table.organizationId, table.id),
    index("idx_contacts_org_lifecycle").on(
      table.organizationId,
      table.lifecycleStatus
    ),
    index("idx_contacts_org_email_lower")
      .on(table.organizationId, sql`lower(${table.email})`)
      .where(sql`${table.email} IS NOT NULL`),
    index("idx_contacts_org_phone")
      .on(table.organizationId, table.phone)
      .where(sql`${table.phone} IS NOT NULL`),
    index("idx_contacts_org_assigned_user")
      .on(table.organizationId, table.assignedUserId)
      .where(sql`${table.assignedUserId} IS NOT NULL`),
    index("idx_contacts_org_created").on(table.organizationId, table.createdAt),
  ]
);

