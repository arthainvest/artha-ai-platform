CREATE TYPE "public"."platform_membership_status" AS ENUM('active', 'suspended', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."platform_role" AS ENUM('platform_admin', 'platform_reviewer');--> statement-breakpoint
CREATE TYPE "public"."review_assignment_scope" AS ENUM('credential', 'content');--> statement-breakpoint
CREATE TYPE "public"."review_assignment_status" AS ENUM('active', 'completed', 'revoked');--> statement-breakpoint
CREATE TABLE "automation_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"category" text NOT NULL,
	"vertical" "vertical_type" DEFAULT 'mfd' NOT NULL,
	"version_number" integer DEFAULT 1 NOT NULL,
	"trigger_event_type" text NOT NULL,
	"conditions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"actions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requires_consent_check" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_feature_entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"feature_key" text NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"usage_limit" integer,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"effective_to" timestamp with time zone,
	"updated_by" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_administrative_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"actor_role" "platform_role" NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"organization_id" uuid,
	"professional_id" uuid,
	"reason" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "platform_role" NOT NULL,
	"status" "platform_membership_status" DEFAULT 'active' NOT NULL,
	"granted_by" uuid,
	"grant_reason" text NOT NULL,
	"revoked_by" uuid,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_review_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"reviewer_user_id" uuid NOT NULL,
	"scope_type" "review_assignment_scope" NOT NULL,
	"target_id" uuid NOT NULL,
	"status" "review_assignment_status" DEFAULT 'active' NOT NULL,
	"assigned_by" uuid NOT NULL,
	"reason" text,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "automation_templates" ADD CONSTRAINT "automation_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_feature_entitlements" ADD CONSTRAINT "organization_feature_entitlements_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_feature_entitlements" ADD CONSTRAINT "organization_feature_entitlements_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_administrative_actions" ADD CONSTRAINT "platform_administrative_actions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_administrative_actions" ADD CONSTRAINT "platform_administrative_actions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_memberships" ADD CONSTRAINT "platform_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_memberships" ADD CONSTRAINT "platform_memberships_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_memberships" ADD CONSTRAINT "platform_memberships_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_review_assignments" ADD CONSTRAINT "platform_review_assignments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_review_assignments" ADD CONSTRAINT "platform_review_assignments_reviewer_user_id_users_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_review_assignments" ADD CONSTRAINT "platform_review_assignments_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_automation_templates_key_ver" ON "automation_templates" USING btree ("template_key","version_number");--> statement-breakpoint
CREATE INDEX "idx_automation_templates_active" ON "automation_templates" USING btree ("is_active","vertical");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_org_feature_entitlements_org_key" ON "organization_feature_entitlements" USING btree ("organization_id","feature_key");--> statement-breakpoint
CREATE INDEX "idx_platform_admin_actions_actor_time" ON "platform_administrative_actions" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_platform_admin_actions_org_time" ON "platform_administrative_actions" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_platform_memberships_user" ON "platform_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_platform_memberships_role_status" ON "platform_memberships" USING btree ("role","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_platform_review_active_target" ON "platform_review_assignments" USING btree ("organization_id","scope_type","target_id") WHERE "platform_review_assignments"."status" = 'active';--> statement-breakpoint
CREATE INDEX "idx_platform_review_assignments_reviewer" ON "platform_review_assignments" USING btree ("reviewer_user_id","status");

--> statement-breakpoint
-- R8 Database-Level Row Level Security (Platform & Tenant Isolation)
ALTER TABLE "platform_review_assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_review_assignments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_platform_review_assignments_isolation" ON "platform_review_assignments"
  USING (
    current_setting('app.is_platform_actor', true) = 'true'
    OR "organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_platform_actor', true) = 'true'
    OR "organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid
  );--> statement-breakpoint

ALTER TABLE "organization_feature_entitlements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization_feature_entitlements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_org_feature_entitlements_isolation" ON "organization_feature_entitlements"
  USING (
    current_setting('app.is_platform_actor', true) = 'true'
    OR "organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_platform_actor', true) = 'true'
  );--> statement-breakpoint

ALTER TABLE "platform_memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_memberships" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_platform_memberships_platform_only" ON "platform_memberships"
  USING (current_setting('app.is_platform_actor', true) = 'true')
  WITH CHECK (current_setting('app.is_platform_actor', true) = 'true');--> statement-breakpoint

ALTER TABLE "platform_administrative_actions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_administrative_actions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_platform_admin_actions_platform_only" ON "platform_administrative_actions"
  USING (current_setting('app.is_platform_actor', true) = 'true')
  WITH CHECK (current_setting('app.is_platform_actor', true) = 'true');--> statement-breakpoint

ALTER TABLE "automation_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "automation_templates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_automation_templates_read_all_write_platform" ON "automation_templates"
  USING (true)
  WITH CHECK (current_setting('app.is_platform_actor', true) = 'true');
