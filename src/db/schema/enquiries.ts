import { sql } from "drizzle-orm";
import {
  boolean,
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
import { professionals } from "./brand-passport";
import { contacts } from "./contacts";
import { enquirySubmissionStatusEnum } from "./enums";
import { leads } from "./leads";
import { organizations } from "./organizations";
import { trustPages, trustPageVersions } from "./trust-pages";

export const enquirySubmissions = pgTable(
  "enquiry_submissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    trustPageId: uuid("trust_page_id").notNull(),
    trustPageVersionId: uuid("trust_page_version_id").references(
      () => trustPageVersions.id,
      { onDelete: "set null" }
    ),
    contactId: uuid("contact_id"),
    leadId: uuid("lead_id"),
    idempotencyKey: text("idempotency_key"),
    submittedName: text("submitted_name").notNull(),
    normalizedEmail: text("normalized_email"),
    normalizedPhone: text("normalized_phone"),
    preferredContactMethod: text("preferred_contact_method")
      .notNull()
      .default("phone"),
    enquiryCategory: text("enquiry_category").notNull(),
    message: text("message"),
    source: text("source").notNull().default("trust_page"),
    submissionStatus: enquirySubmissionStatusEnum("submission_status")
      .notNull()
      .default("received"),
    privacyNoticeVersion: text("privacy_notice_version").notNull(),
    marketingConsentGranted: boolean("marketing_consent_granted")
      .notNull()
      .default(false),
    attribution: jsonb("attribution")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_enquiry_submissions_org_id").on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_enquiry_submissions_org_prof",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.trustPageId],
      foreignColumns: [trustPages.organizationId, trustPages.id],
      name: "fk_enquiry_submissions_org_page",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
      name: "fk_enquiry_submissions_org_contact",
    }).onDelete("set null"),
    foreignKey({
      columns: [table.organizationId, table.leadId],
      foreignColumns: [leads.organizationId, leads.id],
      name: "fk_enquiry_submissions_org_lead",
    }).onDelete("set null"),
    uniqueIndex("uq_enquiry_submissions_org_page_idem")
      .on(table.organizationId, table.trustPageId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index("idx_enquiry_submissions_org_prof_created").on(
      table.organizationId,
      table.professionalId,
      sql`${table.createdAt} DESC`
    ),
  ]
);

