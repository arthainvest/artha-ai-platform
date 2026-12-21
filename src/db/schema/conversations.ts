import { sql } from "drizzle-orm";
import {
  boolean,
  foreignKey,
  index,
  pgTable,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { contacts } from "./contacts";
import { channelTypeEnum, conversationStatusEnum } from "./enums";
import { leads } from "./leads";
import { organizations } from "./organizations";
import { users } from "./users";

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").notNull(),
    leadId: uuid("lead_id"),
    channel: channelTypeEnum("channel").notNull(),
    status: conversationStatusEnum("status").notNull().default("open"),
    assignedUserId: uuid("assigned_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    aiEnabled: boolean("ai_enabled").notNull().default(true),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    lastMessageAt: timestamp("last_message_at", {
      withTimezone: true,
      mode: "date",
    }),
    closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_conversations_org_id").on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
      name: "fk_conversations_org_contact",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.leadId],
      foreignColumns: [leads.organizationId, leads.id],
      name: "fk_conversations_org_lead",
    }).onDelete("set null"),
    index("idx_conversations_org_status_last_msg").on(
      table.organizationId,
      table.status,
      table.lastMessageAt
    ),
    index("idx_conversations_org_contact").on(
      table.organizationId,
      table.contactId
    ),
    index("idx_conversations_org_assigned_user")
      .on(table.organizationId, table.assignedUserId)
      .where(sql`${table.assignedUserId} IS NOT NULL`),
    index("idx_conversations_org_created").on(
      table.organizationId,
      table.createdAt
    ),
  ]
);

