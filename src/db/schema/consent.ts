import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { contacts } from "./contacts";
import { channelTypeEnum, consentStatusEnum, consentTypeEnum } from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const consentRecords = pgTable(
  "consent_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").notNull(),
    recordedByUserId: uuid("recorded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    consentType: consentTypeEnum("consent_type").notNull(),
    channel: channelTypeEnum("channel").notNull(),
    purpose: text("purpose").notNull(),
    status: consentStatusEnum("status").notNull(),
    consentSource: text("consent_source").notNull(),
    consentTextVersion: text("consent_text_version").notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true, mode: "date" }),
    withdrawnAt: timestamp("withdrawn_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
      name: "fk_consent_records_org_contact",
    }).onDelete("cascade"),
    check(
      "chk_consent_granted_timestamp",
      sql`${table.status} != 'granted' OR ${table.grantedAt} IS NOT NULL`
    ),
    check(
      "chk_consent_withdrawn_timestamp",
      sql`${table.status} != 'withdrawn' OR ${table.withdrawnAt} IS NOT NULL`
    ),
    index("idx_consent_records_org_contact_type_channel").on(
      table.organizationId,
      table.contactId,
      table.consentType,
      table.channel,
      table.createdAt
    ),
  ]
);

