import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  platformMembershipStatusEnum,
  platformRoleEnum,
  reviewAssignmentScopeEnum,
  reviewAssignmentStatusEnum,
  verticalTypeEnum,
} from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const platformMemberships = pgTable(
  "platform_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: platformRoleEnum("role").notNull(),
    status: platformMembershipStatusEnum("status").notNull().default("active"),
    grantedBy: uuid("granted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    grantReason: text("grant_reason").notNull(),
    revokedBy: uuid("revoked_by").references(() => users.id, {
      onDelete: "set null",
    }),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_platform_memberships_user").on(table.userId),
    index("idx_platform_memberships_role_status").on(table.role, table.status),
  ]
);

export const platformReviewAssignments = pgTable(
  "platform_review_assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    reviewerUserId: uuid("reviewer_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scopeType: reviewAssignmentScopeEnum("scope_type").notNull(),
    targetId: uuid("target_id").notNull(),
    status: reviewAssignmentStatusEnum("status").notNull().default("active"),
    assignedBy: uuid("assigned_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    reason: text("reason"),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_platform_review_active_target")
      .on(table.organizationId, table.scopeType, table.targetId)
      .where(sql`${table.status} = 'active'`),
    index("idx_platform_review_assignments_reviewer").on(
      table.reviewerUserId,
      table.status
    ),
  ]
);

export const platformAdministrativeActions = pgTable(
  "platform_administrative_actions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    actorRole: platformRoleEnum("actor_role").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    professionalId: uuid("professional_id"),
    reason: text("reason").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_platform_admin_actions_actor_time").on(
      table.actorUserId,
      table.createdAt
    ),
    index("idx_platform_admin_actions_org_time").on(
      table.organizationId,
      table.createdAt
    ),
  ]
);

export const organizationFeatureEntitlements = pgTable(
  "organization_feature_entitlements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    featureKey: text("feature_key").notNull(),
    isEnabled: boolean("is_enabled").notNull().default(true),
    usageLimit: integer("usage_limit"),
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
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_org_feature_entitlements_org_key").on(
      table.organizationId,
      table.featureKey
    ),
  ]
);

export const automationTemplates = pgTable(
  "automation_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    templateKey: text("template_key").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    category: text("category").notNull(),
    vertical: verticalTypeEnum("vertical").notNull().default("mfd"),
    versionNumber: integer("version_number").notNull().default(1),
    triggerEventType: text("trigger_event_type").notNull(),
    conditions: jsonb("conditions")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    actions: jsonb("actions")
      .$type<Array<Record<string, unknown>>>()
      .notNull()
      .default([]),
    requiresConsentCheck: boolean("requires_consent_check")
      .notNull()
      .default(true),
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
    uniqueIndex("uq_automation_templates_key_ver").on(
      table.templateKey,
      table.versionNumber
    ),
    index("idx_automation_templates_active").on(table.isActive, table.vertical),
  ]
);

