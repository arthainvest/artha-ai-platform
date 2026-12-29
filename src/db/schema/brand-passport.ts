import { sql } from "drizzle-orm";
import {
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
  brandPassportLifecycleEnum,
  brandPassportVersionStatusEnum,
  onboardingStatusEnum,
  professionalStatusEnum,
  verticalTypeEnum,
} from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const professionals = pgTable(
  "professionals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    vertical: verticalTypeEnum("vertical").notNull().default("mfd"),
    displayName: text("display_name").notNull(),
    professionalTitle: text("professional_title"),
    status: professionalStatusEnum("status").notNull().default("draft"),
    onboardingStatus: onboardingStatusEnum("onboarding_status")
      .notNull()
      .default("not_started"),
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
    archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    unique("uq_professionals_org_id").on(table.organizationId, table.id),
    uniqueIndex("uq_professionals_org_user_active")
      .on(table.organizationId, table.userId)
      .where(sql`${table.userId} IS NOT NULL AND ${table.status} != 'archived'`),
    index("idx_professionals_org_status").on(
      table.organizationId,
      table.status,
      table.createdAt
    ),
  ]
);

export const brandPassports = pgTable(
  "brand_passports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    currentDraftVersionId: uuid("current_draft_version_id"),
    approvedVersionId: uuid("approved_version_id"),
    lifecycleStatus: brandPassportLifecycleEnum("lifecycle_status")
      .notNull()
      .default("draft"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_brand_passports_org_prof",
    }).onDelete("cascade"),
    unique("uq_brand_passports_org_id").on(table.organizationId, table.id),
    uniqueIndex("uq_brand_passports_org_prof_active")
      .on(table.organizationId, table.professionalId)
      .where(sql`${table.lifecycleStatus} != 'archived'`),
  ]
);

export const brandPassportVersions = pgTable(
  "brand_passport_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    brandPassportId: uuid("brand_passport_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    revision: integer("revision").notNull().default(1),
    status: brandPassportVersionStatusEnum("status")
      .notNull()
      .default("draft"),
    schemaVersion: integer("schema_version").notNull().default(1),
    profileData: jsonb("profile_data")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    brandPreferences: jsonb("brand_preferences")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    communicationPreferences: jsonb("communication_preferences")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    submittedBy: uuid("submitted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewReason: text("review_reason"),
    contentHash: text("content_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    submittedAt: timestamp("submitted_at", {
      withTimezone: true,
      mode: "date",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.brandPassportId],
      foreignColumns: [brandPassports.organizationId, brandPassports.id],
      name: "fk_brand_passport_versions_org_passport",
    }).onDelete("cascade"),
    unique("uq_brand_passport_versions_org_id").on(
      table.organizationId,
      table.id
    ),
    uniqueIndex("uq_brand_passport_versions_passport_ver").on(
      table.brandPassportId,
      table.versionNumber
    ),
    index("idx_brand_passport_versions_org_status").on(
      table.organizationId,
      table.brandPassportId,
      table.status
    ),
  ]
);

