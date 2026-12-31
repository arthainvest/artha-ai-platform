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
import { contentProjects, contentVersions } from "./content";
import {
  channelTypeEnum,
  complianceClassificationEnum,
  complianceFindingSeverityEnum,
  complianceRunStatusEnum,
  contentReviewStatusEnum,
  publicationAuthStatusEnum,
  verticalTypeEnum,
} from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const compliancePolicySets = pgTable(
  "compliance_policy_sets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    policyKey: text("policy_key").notNull(),
    name: text("name").notNull(),
    vertical: verticalTypeEnum("vertical").notNull().default("mfd"),
    isSystemBaseline: boolean("is_system_baseline").notNull().default(false),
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
    uniqueIndex("uq_compliance_policy_sets_org_key").on(
      table.organizationId,
      table.policyKey
    ),
    index("idx_compliance_policy_sets_vertical_active").on(
      table.vertical,
      table.isActive
    ),
  ]
);

export const compliancePolicyVersions = pgTable(
  "compliance_policy_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    policySetId: uuid("policy_set_id")
      .notNull()
      .references(() => compliancePolicySets.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    versionNumber: integer("version_number").notNull(),
    effectiveFrom: timestamp("effective_from", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    effectiveTo: timestamp("effective_to", {
      withTimezone: true,
      mode: "date",
    }),
    rules: jsonb("rules")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    provenance: jsonb("provenance")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    contentHash: text("content_hash").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_compliance_policy_versions_set_ver").on(
      table.policySetId,
      table.versionNumber
    ),
    index("idx_compliance_policy_versions_org_active").on(
      table.organizationId,
      table.isActive
    ),
  ]
);

export const compliancePreflightRuns = pgTable(
  "compliance_preflight_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    contentProjectId: uuid("content_project_id").notNull(),
    contentVersionId: uuid("content_version_id")
      .notNull()
      .references(() => contentVersions.id, { onDelete: "cascade" }),
    contentHash: text("content_hash").notNull(),
    policyVersionIds: jsonb("policy_version_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    dependencyFingerprint: text("dependency_fingerprint").notNull(),
    classification: complianceClassificationEnum("classification").notNull(),
    executionStatus: complianceRunStatusEnum("execution_status").notNull(),
    safeReasonCode: text("safe_reason_code"),
    advisoryAiUsed: boolean("advisory_ai_used").notNull().default(false),
    advisoryModel: text("advisory_model"),
    idempotencyKey: text("idempotency_key"),
    requestedBy: uuid("requested_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_compliance_preflight_runs_org_id").on(
      table.organizationId,
      table.id
    ),
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_compliance_preflight_org_prof",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.contentProjectId],
      foreignColumns: [contentProjects.organizationId, contentProjects.id],
      name: "fk_compliance_preflight_org_proj",
    }).onDelete("cascade"),
    uniqueIndex("uq_compliance_preflight_org_ver_idem")
      .on(table.organizationId, table.contentVersionId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index("idx_compliance_preflight_org_ver_created").on(
      table.organizationId,
      table.contentVersionId,
      sql`${table.createdAt} DESC`
    ),
  ]
);

export const complianceFindings = pgTable(
  "compliance_findings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    preflightRunId: uuid("preflight_run_id").notNull(),
    ruleId: text("rule_id").notNull(),
    ruleVersion: text("rule_version").notNull(),
    category: text("category").notNull(),
    severity: complianceFindingSeverityEnum("severity").notNull(),
    isBlocking: boolean("is_blocking").notNull().default(false),
    affectedField: text("affected_field").notNull(),
    safeExcerpt: text("safe_excerpt"),
    explanation: text("explanation").notNull(),
    remediationGuidance: text("remediation_guidance").notNull(),
    sourceRef: text("source_ref"),
    acknowledgementEligible: boolean("acknowledgement_eligible")
      .notNull()
      .default(false),
    acknowledgedBy: uuid("acknowledged_by").references(() => users.id, {
      onDelete: "set null",
    }),
    acknowledgedAt: timestamp("acknowledged_at", {
      withTimezone: true,
      mode: "date",
    }),
    acknowledgementReason: text("acknowledgement_reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.preflightRunId],
      foreignColumns: [
        compliancePreflightRuns.organizationId,
        compliancePreflightRuns.id,
      ],
      name: "fk_compliance_findings_org_run",
    }).onDelete("cascade"),
    index("idx_compliance_findings_org_run").on(
      table.organizationId,
      table.preflightRunId
    ),
  ]
);

export const contentReviewRequests = pgTable(
  "content_review_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    contentProjectId: uuid("content_project_id").notNull(),
    contentVersionId: uuid("content_version_id")
      .notNull()
      .references(() => contentVersions.id, { onDelete: "cascade" }),
    contentHash: text("content_hash").notNull(),
    preflightRunId: uuid("preflight_run_id").notNull(),
    submittedBy: uuid("submitted_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    assignedReviewerId: uuid("assigned_reviewer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    status: contentReviewStatusEnum("status").notNull().default("submitted"),
    targetChannel: channelTypeEnum("target_channel").notNull().default("website"),
    submissionNote: text("submission_note"),
    submittedAt: timestamp("submitted_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_content_review_requests_org_id").on(
      table.organizationId,
      table.id
    ),
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_content_review_requests_org_prof",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.contentProjectId],
      foreignColumns: [contentProjects.organizationId, contentProjects.id],
      name: "fk_content_review_requests_org_proj",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.preflightRunId],
      foreignColumns: [
        compliancePreflightRuns.organizationId,
        compliancePreflightRuns.id,
      ],
      name: "fk_content_review_requests_org_run",
    }).onDelete("restrict"),
    uniqueIndex("uq_content_review_active_version")
      .on(table.organizationId, table.contentVersionId)
      .where(sql`${table.status} IN ('submitted', 'under_review')`),
    index("idx_content_review_requests_org_status").on(
      table.organizationId,
      table.status,
      table.submittedAt
    ),
  ]
);

export const contentReviewDecisions = pgTable(
  "content_review_decisions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    reviewRequestId: uuid("review_request_id").notNull(),
    contentVersionId: uuid("content_version_id")
      .notNull()
      .references(() => contentVersions.id, { onDelete: "cascade" }),
    reviewerUserId: uuid("reviewer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    decision: contentReviewStatusEnum("decision").notNull(),
    comment: text("comment").notNull(),
    dependencyFingerprint: text("dependency_fingerprint").notNull(),
    policyVersionIds: jsonb("policy_version_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_content_review_decisions_org_id").on(
      table.organizationId,
      table.id
    ),
    foreignKey({
      columns: [table.organizationId, table.reviewRequestId],
      foreignColumns: [
        contentReviewRequests.organizationId,
        contentReviewRequests.id,
      ],
      name: "fk_content_review_decisions_org_req",
    }).onDelete("cascade"),
    index("idx_content_review_decisions_org_req").on(
      table.organizationId,
      table.reviewRequestId,
      table.createdAt
    ),
  ]
);

export const contentPublicationAuthorizations = pgTable(
  "content_publication_authorizations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    contentProjectId: uuid("content_project_id").notNull(),
    contentVersionId: uuid("content_version_id")
      .notNull()
      .references(() => contentVersions.id, { onDelete: "cascade" }),
    contentHash: text("content_hash").notNull(),
    reviewRequestId: uuid("review_request_id").notNull(),
    reviewDecisionId: uuid("review_decision_id").notNull(),
    preflightRunId: uuid("preflight_run_id").notNull(),
    channel: channelTypeEnum("channel").notNull(),
    status: publicationAuthStatusEnum("status").notNull().default("authorized"),
    authorizedBy: uuid("authorized_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    authorizedAt: timestamp("authorized_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }),
    revokedBy: uuid("revoked_by").references(() => users.id, {
      onDelete: "set null",
    }),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    invalidationReason: text("invalidation_reason"),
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
      name: "fk_content_pub_auth_org_prof",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.contentProjectId],
      foreignColumns: [contentProjects.organizationId, contentProjects.id],
      name: "fk_content_pub_auth_org_proj",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.reviewRequestId],
      foreignColumns: [
        contentReviewRequests.organizationId,
        contentReviewRequests.id,
      ],
      name: "fk_content_pub_auth_org_req",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.organizationId, table.reviewDecisionId],
      foreignColumns: [
        contentReviewDecisions.organizationId,
        contentReviewDecisions.id,
      ],
      name: "fk_content_pub_auth_org_dec",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.organizationId, table.preflightRunId],
      foreignColumns: [
        compliancePreflightRuns.organizationId,
        compliancePreflightRuns.id,
      ],
      name: "fk_content_pub_auth_org_run",
    }).onDelete("restrict"),
    uniqueIndex("uq_content_pub_auth_active_ver_chan")
      .on(table.organizationId, table.contentVersionId, table.channel)
      .where(sql`${table.status} = 'authorized'`),
    index("idx_content_pub_auth_org_proj_status").on(
      table.organizationId,
      table.contentProjectId,
      table.status
    ),
  ]
);

