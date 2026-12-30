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
  brandAssetStatusEnum,
  brandAssetTypeEnum,
  brandFactTypeEnum,
  channelTypeEnum,
  credentialLifecycleEnum,
  credentialTypeEnum,
  credentialVerificationEnum,
  disclosureCategoryEnum,
  trustItemVersionStatusEnum,
  verticalTypeEnum,
} from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const credentials = pgTable(
  "credentials",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    credentialType: credentialTypeEnum("credential_type").notNull(),
    currentDraftVersionId: uuid("current_draft_version_id"),
    approvedVersionId: uuid("approved_version_id"),
    lifecycleStatus: credentialLifecycleEnum("lifecycle_status")
      .notNull()
      .default("draft"),
    verificationStatus: credentialVerificationEnum("verification_status")
      .notNull()
      .default("self_reported"),
    publicVisibility: boolean("public_visibility").notNull().default(false),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    revocationReason: text("revocation_reason"),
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
      name: "fk_credentials_org_prof",
    }).onDelete("cascade"),
    unique("uq_credentials_org_id").on(table.organizationId, table.id),
    index("idx_credentials_org_prof_status").on(
      table.organizationId,
      table.professionalId,
      table.lifecycleStatus
    ),
  ]
);

export const credentialVersions = pgTable(
  "credential_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    credentialId: uuid("credential_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    revision: integer("revision").notNull().default(1),
    status: trustItemVersionStatusEnum("status").notNull().default("draft"),
    credentialIdentifier: text("credential_identifier").notNull(),
    issuingAuthority: text("issuing_authority").notNull(),
    title: text("title").notNull(),
    holderName: text("holder_name").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true, mode: "date" }),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }),
    contentHash: text("content_hash").notNull(),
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
    verificationMethod: text("verification_method"),
    submittedAt: timestamp("submitted_at", { withTimezone: true, mode: "date" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.credentialId],
      foreignColumns: [credentials.organizationId, credentials.id],
      name: "fk_credential_versions_org_cred",
    }).onDelete("cascade"),
    uniqueIndex("uq_credential_versions_cred_ver").on(
      table.credentialId,
      table.versionNumber
    ),
    index("idx_credential_versions_org_expires").on(
      table.organizationId,
      table.expiresAt
    ),
  ]
);

export const credentialEvidence = pgTable(
  "credential_evidence",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    credentialId: uuid("credential_id").notNull(),
    storageProvider: text("storage_provider").notNull(),
    storageKey: text("storage_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size").notNull(),
    sha256Hash: text("sha256_hash").notNull(),
    status: text("status").notNull().default("attached"),
    uploadedBy: uuid("uploaded_by").references(() => users.id, {
      onDelete: "set null",
    }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_credential_evidence_org_prof",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.credentialId],
      foreignColumns: [credentials.organizationId, credentials.id],
      name: "fk_credential_evidence_org_cred",
    }).onDelete("cascade"),
    index("idx_credential_evidence_org_cred").on(
      table.organizationId,
      table.credentialId
    ),
  ]
);

export const disclosures = pgTable(
  "disclosures",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    category: disclosureCategoryEnum("category").notNull(),
    currentDraftVersionId: uuid("current_draft_version_id"),
    approvedVersionId: uuid("approved_version_id"),
    status: text("status").notNull().default("draft"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true, mode: "date" }),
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
      name: "fk_disclosures_org_prof",
    }).onDelete("cascade"),
    unique("uq_disclosures_org_id").on(table.organizationId, table.id),
    index("idx_disclosures_org_prof_cat").on(
      table.organizationId,
      table.professionalId,
      table.category
    ),
  ]
);

export const disclosureVersions = pgTable(
  "disclosure_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    disclosureId: uuid("disclosure_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    revision: integer("revision").notNull().default(1),
    status: trustItemVersionStatusEnum("status").notNull().default("draft"),
    title: text("title").notNull(),
    disclosureText: text("disclosure_text").notNull(),
    language: text("language").notNull().default("en"),
    applicableVertical: verticalTypeEnum("applicable_vertical").notNull(),
    contentCategory: text("content_category"),
    applicableChannel: channelTypeEnum("applicable_channel"),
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
    contentHash: text("content_hash").notNull(),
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
    submittedAt: timestamp("submitted_at", { withTimezone: true, mode: "date" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.disclosureId],
      foreignColumns: [disclosures.organizationId, disclosures.id],
      name: "fk_disclosure_versions_org_disc",
    }).onDelete("cascade"),
    uniqueIndex("uq_disclosure_versions_disc_ver").on(
      table.disclosureId,
      table.versionNumber
    ),
  ]
);

export const approvedBrandFacts = pgTable(
  "approved_brand_facts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    factType: brandFactTypeEnum("fact_type").notNull(),
    isSensitiveClaim: boolean("is_sensitive_claim").notNull().default(false),
    currentDraftVersionId: uuid("current_draft_version_id"),
    approvedVersionId: uuid("approved_version_id"),
    status: text("status").notNull().default("draft"),
    publicVisibility: boolean("public_visibility").notNull().default(false),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true, mode: "date" }),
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
      name: "fk_brand_facts_org_prof",
    }).onDelete("cascade"),
    unique("uq_brand_facts_org_id").on(table.organizationId, table.id),
    index("idx_brand_facts_org_prof_type").on(
      table.organizationId,
      table.professionalId,
      table.factType
    ),
  ]
);

export const brandFactVersions = pgTable(
  "brand_fact_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    factId: uuid("fact_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    revision: integer("revision").notNull().default(1),
    status: trustItemVersionStatusEnum("status").notNull().default("draft"),
    structuredValue: jsonb("structured_value")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    displayValue: text("display_value").notNull(),
    evidenceReference: text("evidence_reference"),
    source: text("source").notNull(),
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
    contentHash: text("content_hash").notNull(),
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
    submittedAt: timestamp("submitted_at", { withTimezone: true, mode: "date" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.factId],
      foreignColumns: [approvedBrandFacts.organizationId, approvedBrandFacts.id],
      name: "fk_brand_fact_versions_org_fact",
    }).onDelete("cascade"),
    uniqueIndex("uq_brand_fact_versions_fact_ver").on(
      table.factId,
      table.versionNumber
    ),
  ]
);

export const testimonials = pgTable(
  "testimonials",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    testimonialText: text("testimonial_text").notNull(),
    displayAttribution: text("display_attribution").notNull(),
    source: text("source").notNull(),
    consentEvidenceRef: text("consent_evidence_ref").notNull(),
    status: trustItemVersionStatusEnum("status").notNull().default("draft"),
    publicVisibility: boolean("public_visibility").notNull().default(false),
    submittedBy: uuid("submitted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewReason: text("review_reason"),
    submittedAt: timestamp("submitted_at", { withTimezone: true, mode: "date" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true, mode: "date" }),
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
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_testimonials_org_prof",
    }).onDelete("cascade"),
    index("idx_testimonials_org_prof_status").on(
      table.organizationId,
      table.professionalId,
      table.status
    ),
  ]
);

export const brandAssets = pgTable(
  "brand_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    assetType: brandAssetTypeEnum("asset_type").notNull(),
    storageProvider: text("storage_provider").notNull(),
    storageKey: text("storage_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size").notNull(),
    sha256Hash: text("sha256_hash").notNull(),
    widthPx: integer("width_px"),
    heightPx: integer("height_px"),
    altText: text("alt_text"),
    status: brandAssetStatusEnum("status").notNull().default("uploaded"),
    publicEligible: boolean("public_eligible").notNull().default(false),
    reviewedBy: uuid("reviewed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "date" }),
    createdBy: uuid("created_by").references(() => users.id, {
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
      name: "fk_brand_assets_org_prof",
    }).onDelete("cascade"),
    uniqueIndex("uq_brand_assets_org_storage_key").on(
      table.organizationId,
      table.storageKey
    ),
    index("idx_brand_assets_org_prof_type").on(
      table.organizationId,
      table.professionalId,
      table.assetType,
      table.status
    ),
  ]
);
