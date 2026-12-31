import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { professionals } from "./brand-passport";
import { contacts } from "./contacts";
import { dataProvenanceEnum, leadStatusEnum, priorityEnum } from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").notNull(),
    professionalId: uuid("professional_id"),
    enquiryCategory: text("enquiry_category"),
    title: text("title").notNull(),
    description: text("description"),
    status: leadStatusEnum("status").notNull().default("new"),
    priority: priorityEnum("priority").notNull().default("medium"),
    source: text("source").notNull().default("manual"),
    assignedUserId: uuid("assigned_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    productInterest: text("product_interest"),
    budgetMin: numeric("budget_min", { precision: 18, scale: 2 }),
    budgetMax: numeric("budget_max", { precision: 18, scale: 2 }),
    budgetCurrency: varchar("budget_currency", { length: 3 })
      .notNull()
      .default("INR"),
    budgetProvenance: dataProvenanceEnum("budget_provenance")
      .notNull()
      .default("unverified"),
    investmentHorizon: text("investment_horizon"),
    nextFollowUpAt: timestamp("next_follow_up_at", {
      withTimezone: true,
      mode: "date",
    }),
    convertedAt: timestamp("converted_at", {
      withTimezone: true,
      mode: "date",
    }),
    lostReason: text("lost_reason"),
    archivedAt: timestamp("archived_at", {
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
    unique("uq_leads_org_id").on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.contactId],
      foreignColumns: [contacts.organizationId, contacts.id],
      name: "fk_leads_org_contact",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_leads_org_prof",
    }).onDelete("set null"),
    index("idx_leads_org_prof_status").on(
      table.organizationId,
      table.professionalId,
      table.status
    ),
    check(
      "chk_leads_budget_non_negative",
      sql`(${table.budgetMin} IS NULL OR ${table.budgetMin} >= 0) AND (${table.budgetMax} IS NULL OR ${table.budgetMax} >= 0)`
    ),
    check(
      "chk_leads_budget_range",
      sql`${table.budgetMin} IS NULL OR ${table.budgetMax} IS NULL OR ${table.budgetMin} <= ${table.budgetMax}`
    ),
    index("idx_leads_org_status").on(table.organizationId, table.status),
    index("idx_leads_org_contact").on(table.organizationId, table.contactId),
    index("idx_leads_org_assigned_user")
      .on(table.organizationId, table.assignedUserId)
      .where(sql`${table.assignedUserId} IS NOT NULL`),
    index("idx_leads_org_next_follow_up")
      .on(table.organizationId, table.nextFollowUpAt)
      .where(sql`${table.nextFollowUpAt} IS NOT NULL`),
    index("idx_leads_org_created").on(table.organizationId, table.createdAt),
    index("idx_leads_org_archived").on(table.organizationId, table.archivedAt),
  ]
);

export const leadActivities = pgTable(
  "lead_activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    activityType: text("activity_type").notNull(),
    description: text("description").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.leadId],
      foreignColumns: [leads.organizationId, leads.id],
      name: "fk_lead_activities_org_lead",
    }).onDelete("cascade"),
    index("idx_lead_activities_org_lead_created").on(
      table.organizationId,
      table.leadId,
      table.createdAt
    ),
  ]
);

