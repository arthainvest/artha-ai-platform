import { sql } from "drizzle-orm";
import {
  boolean,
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
import {
  channelTypeEnum,
  contentGenerationStatusEnum,
  contentProjectStatusEnum,
  contentSourceTypeEnum,
  contentTypeEnum,
  verticalTypeEnum,
} from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const contentTemplates = pgTable(
  "content_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    scope: text("scope").notNull().default("organization"),
    vertical: verticalTypeEnum("vertical").notNull().default("mfd"),
    category: text("category").notNull(),
    contentType: contentTypeEnum("content_type").notNull(),
    version: integer("version").notNull().default(1),
    name: text("name").notNull(),
    promptTemplate: text("prompt_template").notNull(),
    allowedVariables: jsonb("allowed_variables")
      .$type<string[]>()
      .notNull()
      .default([]),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_content_templates_org_type").on(
      table.organizationId,
      table.contentType,
      table.isActive
    ),
  ]
);

export const contentProjects = pgTable(
  "content_projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    title: text("title").notNull(),
    contentType: contentTypeEnum("content_type").notNull(),
    targetChannel: channelTypeEnum("target_channel").notNull().default("other"),
    language: text("language").notNull().default("en"),
    status: contentProjectStatusEnum("status").notNull().default("draft"),
    currentVersionId: uuid("current_version_id"),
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
      name: "fk_content_projects_org_prof",
    }).onDelete("cascade"),
    unique("uq_content_projects_org_id").on(table.organizationId, table.id),
    index("idx_content_projects_org_prof_status").on(
      table.organizationId,
      table.professionalId,
      table.status,
      table.updatedAt
    ),
  ]
);

export const contentGenerationRuns = pgTable(
  "content_generation_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    contentProjectId: uuid("content_project_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    requestFingerprint: text("request_fingerprint").notNull(),
    status: contentGenerationStatusEnum("status").notNull().default("queued"),
    leaseToken: text("lease_token").notNull(),
    leaseExpiresAt: timestamp("lease_expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    provider: text("provider").notNull(),
    modelName: text("model_name").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    durationMs: integer("duration_ms"),
    safeErrorCode: text("safe_error_code"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "date",
    }),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.contentProjectId],
      foreignColumns: [contentProjects.organizationId, contentProjects.id],
      name: "fk_content_gen_runs_org_proj",
    }).onDelete("cascade"),
    uniqueIndex("uq_content_gen_runs_org_prof_key").on(
      table.organizationId,
      table.professionalId,
      table.idempotencyKey
    ),
    index("idx_content_gen_runs_org_status").on(
      table.organizationId,
      table.status,
      table.leaseExpiresAt
    ),
  ]
);

export const contentVersions = pgTable(
  "content_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    contentProjectId: uuid("content_project_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    revision: integer("revision").notNull().default(1),
    contentPayload: jsonb("content_payload")
      .$type<Record<string, unknown>>()
      .notNull(),
    contentHash: text("content_hash").notNull(),
    sourceType: contentSourceTypeEnum("source_type").notNull(),
    generationRunId: uuid("generation_run_id").references(
      () => contentGenerationRuns.id,
      { onDelete: "set null" }
    ),
    parentVersionId: uuid("parent_version_id"),
    templateId: text("template_id"),
    templateVersion: integer("template_version"),
    contextFingerprint: text("context_fingerprint"),
    provenance: jsonb("provenance")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    safetyFlags: jsonb("safety_flags")
      .$type<string[]>()
      .notNull()
      .default([]),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.contentProjectId],
      foreignColumns: [contentProjects.organizationId, contentProjects.id],
      name: "fk_content_versions_org_proj",
    }).onDelete("cascade"),
    uniqueIndex("uq_content_versions_proj_ver").on(
      table.contentProjectId,
      table.versionNumber
    ),
    index("idx_content_versions_org_proj").on(
      table.organizationId,
      table.contentProjectId,
      sql`${table.versionNumber} DESC`
    ),
  ]
);

