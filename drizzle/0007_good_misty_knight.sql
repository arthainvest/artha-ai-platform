CREATE TYPE "public"."brand_passport_lifecycle" AS ENUM('draft', 'active', 'archived');--> statement-breakpoint
CREATE TYPE "public"."brand_passport_version_status" AS ENUM('draft', 'submitted', 'approved', 'rejected', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."onboarding_status" AS ENUM('not_started', 'in_progress', 'ready_for_review', 'completed');--> statement-breakpoint
CREATE TYPE "public"."professional_status" AS ENUM('draft', 'active', 'suspended', 'archived');--> statement-breakpoint
CREATE TYPE "public"."vertical_type" AS ENUM('mfd', 'insurance', 'wealth', 'financial_planning', 'ca', 'loan_dsa');--> statement-breakpoint
CREATE TABLE "brand_passport_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"brand_passport_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"status" "brand_passport_version_status" DEFAULT 'draft' NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"profile_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"brand_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"communication_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"submitted_by" uuid,
	"reviewed_by" uuid,
	"review_reason" text,
	"content_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "uq_brand_passport_versions_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "brand_passports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"current_draft_version_id" uuid,
	"approved_version_id" uuid,
	"lifecycle_status" "brand_passport_lifecycle" DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "uq_brand_passports_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "professionals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid,
	"vertical" "vertical_type" DEFAULT 'mfd' NOT NULL,
	"display_name" text NOT NULL,
	"professional_title" text,
	"status" "professional_status" DEFAULT 'draft' NOT NULL,
	"onboarding_status" "onboarding_status" DEFAULT 'not_started' NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "uq_professionals_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "brand_passport_versions" ADD CONSTRAINT "brand_passport_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_passport_versions" ADD CONSTRAINT "brand_passport_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_passport_versions" ADD CONSTRAINT "brand_passport_versions_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_passport_versions" ADD CONSTRAINT "brand_passport_versions_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_passport_versions" ADD CONSTRAINT "fk_brand_passport_versions_org_passport" FOREIGN KEY ("organization_id","brand_passport_id") REFERENCES "public"."brand_passports"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_passports" ADD CONSTRAINT "brand_passports_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_passports" ADD CONSTRAINT "brand_passports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_passports" ADD CONSTRAINT "fk_brand_passports_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professionals" ADD CONSTRAINT "professionals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professionals" ADD CONSTRAINT "professionals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professionals" ADD CONSTRAINT "professionals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professionals" ADD CONSTRAINT "professionals_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_brand_passport_versions_passport_ver" ON "brand_passport_versions" USING btree ("brand_passport_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_brand_passport_versions_org_status" ON "brand_passport_versions" USING btree ("organization_id","brand_passport_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_brand_passports_org_prof_active" ON "brand_passports" USING btree ("organization_id","professional_id") WHERE "brand_passports"."lifecycle_status" != 'archived';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_professionals_org_user_active" ON "professionals" USING btree ("organization_id","user_id") WHERE "professionals"."user_id" IS NOT NULL AND "professionals"."status" != 'archived';--> statement-breakpoint
CREATE INDEX "idx_professionals_org_status" ON "professionals" USING btree ("organization_id","status","created_at");

--> statement-breakpoint
-- R1 Database-Level Row Level Security (Fail-Closed Tenant Isolation)
ALTER TABLE "professionals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "professionals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_professionals_tenant_isolation" ON "professionals"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "brand_passports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brand_passports" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_brand_passports_tenant_isolation" ON "brand_passports"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "brand_passport_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brand_passport_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_brand_passport_versions_tenant_isolation" ON "brand_passport_versions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
