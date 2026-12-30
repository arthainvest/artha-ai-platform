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
import { professionals } from "./brand-passport";
import { trustPageStatusEnum } from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const trustPages = pgTable(
  "trust_pages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    slug: text("slug").notNull(),
    publicId: text("public_id").notNull(),
    status: trustPageStatusEnum("status").notNull().default("draft"),
    currentDraftConfig: jsonb("current_draft_config")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    draftRevision: integer("draft_revision").notNull().default(1),
    publishedVersionId: uuid("published_version_id"),
    widgetConfigId: uuid("widget_config_id"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_trust_pages_org_prof",
    }).onDelete("cascade"),
    unique("uq_trust_pages_org_id").on(table.organizationId, table.id),
    uniqueIndex("uq_trust_pages_slug").on(table.slug),
    uniqueIndex("uq_trust_pages_public_id").on(table.publicId),
    uniqueIndex("uq_trust_pages_org_prof_active")
      .on(table.organizationId, table.professionalId)
      .where(sql`${table.status} != 'archived'`),
    index("idx_trust_pages_status").on(table.status),
  ]
);

export const trustPageVersions = pgTable(
  "trust_page_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    trustPageId: uuid("trust_page_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    slug: text("slug").notNull(),
    snapshotData: jsonb("snapshot_data")
      .$type<Record<string, unknown>>()
      .notNull(),
    dependencies: jsonb("dependencies")
      .$type<Record<string, unknown>>()
      .notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    publishedBy: uuid("published_by").references(() => users.id, {
      onDelete: "set null",
    }),
    publishedAt: timestamp("published_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    unpublishedAt: timestamp("unpublished_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.trustPageId],
      foreignColumns: [trustPages.organizationId, trustPages.id],
      name: "fk_trust_page_versions_org_page",
    }).onDelete("cascade"),
    uniqueIndex("uq_trust_page_versions_page_ver").on(
      table.trustPageId,
      table.versionNumber
    ),
    index("idx_trust_page_versions_org_page").on(
      table.organizationId,
      table.trustPageId
    ),
  ]
);

export const trustPageSlugHistory = pgTable(
  "trust_page_slug_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    trustPageId: uuid("trust_page_id").notNull(),
    slug: text("slug").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.trustPageId],
      foreignColumns: [trustPages.organizationId, trustPages.id],
      name: "fk_trust_page_slug_history_org_page",
    }).onDelete("cascade"),
    uniqueIndex("uq_trust_page_slug_history_slug").on(table.slug),
  ]
);

