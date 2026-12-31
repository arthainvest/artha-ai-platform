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
import { contentVersions } from "./content";
import {
  analyticsEventSourceEnum,
  attributionModelEnum,
  campaignStatusEnum,
  channelTypeEnum,
  growthReportStatusEnum,
} from "./enums";
import { organizations } from "./organizations";
import { trustPages, trustPageVersions } from "./trust-pages";
import { users } from "./users";

export const campaigns = pgTable(
  "campaigns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    channel: channelTypeEnum("channel").notNull().default("other"),
    status: campaignStatusEnum("status").notNull().default("draft"),
    startsAt: timestamp("starts_at", { withTimezone: true, mode: "date" }),
    endsAt: timestamp("ends_at", { withTimezone: true, mode: "date" }),
    contentVersionId: uuid("content_version_id").references(
      () => contentVersions.id,
      { onDelete: "set null" }
    ),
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
    unique("uq_campaigns_org_id").on(table.organizationId, table.id),
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_campaigns_org_prof",
    }).onDelete("cascade"),
    index("idx_campaigns_org_prof_status").on(
      table.organizationId,
      table.professionalId,
      table.status
    ),
  ]
);

export const campaignLinks = pgTable(
  "campaign_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    campaignId: uuid("campaign_id").notNull(),
    shortCode: text("short_code").notNull(),
    destinationType: text("destination_type").notNull().default("trust_page"),
    trustPageId: uuid("trust_page_id"),
    contentVersionId: uuid("content_version_id").references(
      () => contentVersions.id,
      { onDelete: "set null" }
    ),
    ctaType: text("cta_type"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_campaign_links_org_id").on(table.organizationId, table.id),
    uniqueIndex("uq_campaign_links_short_code").on(table.shortCode),
    foreignKey({
      columns: [table.organizationId, table.campaignId],
      foreignColumns: [campaigns.organizationId, campaigns.id],
      name: "fk_campaign_links_org_campaign",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_campaign_links_org_prof",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.organizationId, table.trustPageId],
      foreignColumns: [trustPages.organizationId, trustPages.id],
      name: "fk_campaign_links_org_page",
    }).onDelete("set null"),
  ]
);

export const analyticsSessions = pgTable(
  "analytics_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    sessionTokenHash: text("session_token_hash").notNull(),
    firstTouchSource: text("first_touch_source")
      .notNull()
      .default("direct_or_unknown"),
    firstTouchCampaignId: uuid("first_touch_campaign_id"),
    firstTouchLinkId: uuid("first_touch_link_id"),
    firstTouchAt: timestamp("first_touch_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    lastTouchSource: text("last_touch_source")
      .notNull()
      .default("direct_or_unknown"),
    lastTouchCampaignId: uuid("last_touch_campaign_id"),
    lastTouchLinkId: uuid("last_touch_link_id"),
    lastTouchAt: timestamp("last_touch_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_analytics_sessions_org_token").on(
      table.organizationId,
      table.sessionTokenHash
    ),
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_analytics_sessions_org_prof",
    }).onDelete("cascade"),
    index("idx_analytics_sessions_expires").on(table.expiresAt),
  ]
);

export const analyticsEvents = pgTable(
  "analytics_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    trustPageId: uuid("trust_page_id"),
    trustPageVersionId: uuid("trust_page_version_id").references(
      () => trustPageVersions.id,
      { onDelete: "set null" }
    ),
    campaignId: uuid("campaign_id"),
    campaignLinkId: uuid("campaign_link_id"),
    contentVersionId: uuid("content_version_id").references(
      () => contentVersions.id,
      { onDelete: "set null" }
    ),
    sessionId: uuid("session_id"),
    resourceType: text("resource_type"),
    resourceId: text("resource_id"),
    eventType: text("event_type").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    sourceClass: analyticsEventSourceEnum("source_class").notNull(),
    idempotencyKey: text("idempotency_key"),
    occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    receivedAt: timestamp("received_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_analytics_events_org_prof",
    }).onDelete("cascade"),
    uniqueIndex("uq_analytics_events_org_idem")
      .on(table.organizationId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index("idx_analytics_events_org_prof_type_time").on(
      table.organizationId,
      table.professionalId,
      table.eventType,
      table.occurredAt
    ),
    index("idx_analytics_events_campaign_time").on(
      table.organizationId,
      table.campaignId,
      table.occurredAt
    ),
  ]
);

export const attributionTouches = pgTable(
  "attribution_touches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    model: attributionModelEnum("model").notNull(),
    sourceClassification: text("source_classification")
      .notNull()
      .default("direct_or_unknown"),
    campaignId: uuid("campaign_id"),
    campaignLinkId: uuid("campaign_link_id"),
    contentVersionId: uuid("content_version_id"),
    confidence: text("confidence").notNull().default("direct_or_unknown"),
    touchedAt: timestamp("touched_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_attribution_touches_org_prof",
    }).onDelete("cascade"),
    uniqueIndex("uq_attribution_touches_subject_model").on(
      table.organizationId,
      table.subjectType,
      table.subjectId,
      table.model
    ),
    index("idx_attribution_touches_campaign").on(
      table.organizationId,
      table.campaignId,
      table.model
    ),
  ]
);

export const analyticsDailyRollups = pgTable(
  "analytics_daily_rollups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    bucketDate: text("bucket_date").notNull(),
    metricKey: text("metric_key").notNull(),
    metricValue: integer("metric_value").notNull().default(0),
    campaignId: uuid("campaign_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_analytics_rollups_org_prof",
    }).onDelete("cascade"),
    uniqueIndex("uq_analytics_rollups_bucket").on(
      table.organizationId,
      table.professionalId,
      table.bucketDate,
      table.metricKey,
      sql`COALESCE(${table.campaignId}, '00000000-0000-0000-0000-000000000000'::uuid)`
    ),
  ]
);

export const monthlyGrowthReports = pgTable(
  "monthly_growth_reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull(),
    reportMonth: text("report_month").notNull(),
    reportingTimezone: text("reporting_timezone").notNull().default("Asia/Kolkata"),
    versionNumber: integer("version_number").notNull().default(1),
    status: growthReportStatusEnum("status").notNull().default("completed"),
    metricDefinitionVersion: text("metric_definition_version")
      .notNull()
      .default("v1"),
    dataFreshnessAt: timestamp("data_freshness_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    reportPayload: jsonb("report_payload")
      .$type<Record<string, unknown>>()
      .notNull(),
    contentHash: text("content_hash").notNull(),
    generatedBy: uuid("generated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.professionalId],
      foreignColumns: [professionals.organizationId, professionals.id],
      name: "fk_monthly_growth_reports_org_prof",
    }).onDelete("cascade"),
    uniqueIndex("uq_monthly_growth_reports_prof_month_ver").on(
      table.organizationId,
      table.professionalId,
      table.reportMonth,
      table.versionNumber
    ),
  ]
);

export const analyticsProcessingCheckpoints = pgTable(
  "analytics_processing_checkpoints",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    processorKey: text("processor_key").notNull(),
    lastProcessedAt: timestamp("last_processed_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
    lastEventId: uuid("last_event_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_analytics_checkpoints_org_key").on(
      table.organizationId,
      table.processorKey
    ),
  ]
);

