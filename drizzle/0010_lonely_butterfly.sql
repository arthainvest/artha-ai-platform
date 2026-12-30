CREATE TYPE "public"."content_generation_status" AS ENUM('queued', 'processing', 'succeeded', 'failed', 'blocked', 'cancelled', 'execution_unknown');--> statement-breakpoint
CREATE TYPE "public"."content_project_status" AS ENUM('draft', 'generating', 'generation_failed', 'ready_for_compliance_review', 'archived');--> statement-breakpoint
CREATE TYPE "public"."content_source_type" AS ENUM('ai_generated', 'manually_created', 'manually_edited', 'regenerated', 'template_based');--> statement-breakpoint
CREATE TYPE "public"."content_type" AS ENUM('linkedin_post', 'instagram_caption', 'facebook_post', 'whatsapp_educational_draft', 'email_newsletter_draft', 'educational_article', 'investor_awareness_post', 'professional_introduction', 'faq_draft', 'website_section_copy', 'reel_script', 'festival_greeting', 'educational_carousel');--> statement-breakpoint
CREATE TABLE "content_generation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"content_project_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_fingerprint" text NOT NULL,
	"status" "content_generation_status" DEFAULT 'queued' NOT NULL,
	"lease_token" text NOT NULL,
	"lease_expires_at" timestamp with time zone NOT NULL,
	"provider" text NOT NULL,
	"model_name" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"duration_ms" integer,
	"safe_error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "content_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"title" text NOT NULL,
	"content_type" "content_type" NOT NULL,
	"target_channel" "channel_type" DEFAULT 'other' NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"status" "content_project_status" DEFAULT 'draft' NOT NULL,
	"current_version_id" uuid,
	"created_by" uuid,
	"updated_by" uuid,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_content_projects_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "content_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"scope" text DEFAULT 'organization' NOT NULL,
	"vertical" "vertical_type" DEFAULT 'mfd' NOT NULL,
	"category" text NOT NULL,
	"content_type" "content_type" NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"prompt_template" text NOT NULL,
	"allowed_variables" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"content_project_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"content_payload" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"source_type" "content_source_type" NOT NULL,
	"generation_run_id" uuid,
	"parent_version_id" uuid,
	"template_id" text,
	"template_version" integer,
	"context_fingerprint" text,
	"provenance" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"safety_flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content_generation_runs" ADD CONSTRAINT "content_generation_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_generation_runs" ADD CONSTRAINT "fk_content_gen_runs_org_proj" FOREIGN KEY ("organization_id","content_project_id") REFERENCES "public"."content_projects"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_projects" ADD CONSTRAINT "content_projects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_projects" ADD CONSTRAINT "content_projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_projects" ADD CONSTRAINT "content_projects_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_projects" ADD CONSTRAINT "fk_content_projects_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_templates" ADD CONSTRAINT "content_templates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_templates" ADD CONSTRAINT "content_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_versions" ADD CONSTRAINT "content_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_versions" ADD CONSTRAINT "content_versions_generation_run_id_content_generation_runs_id_fk" FOREIGN KEY ("generation_run_id") REFERENCES "public"."content_generation_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_versions" ADD CONSTRAINT "content_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_versions" ADD CONSTRAINT "fk_content_versions_org_proj" FOREIGN KEY ("organization_id","content_project_id") REFERENCES "public"."content_projects"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_content_gen_runs_org_prof_key" ON "content_generation_runs" USING btree ("organization_id","professional_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "idx_content_gen_runs_org_status" ON "content_generation_runs" USING btree ("organization_id","status","lease_expires_at");--> statement-breakpoint
CREATE INDEX "idx_content_projects_org_prof_status" ON "content_projects" USING btree ("organization_id","professional_id","status","updated_at");--> statement-breakpoint
CREATE INDEX "idx_content_templates_org_type" ON "content_templates" USING btree ("organization_id","content_type","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_content_versions_proj_ver" ON "content_versions" USING btree ("content_project_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_content_versions_org_proj" ON "content_versions" USING btree ("organization_id","content_project_id","version_number" DESC);

--> statement-breakpoint
-- R4 Database-Level Row Level Security (Fail-Closed Tenant Isolation)
ALTER TABLE "content_projects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "content_projects" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_content_projects_tenant_isolation" ON "content_projects"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "content_generation_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "content_generation_runs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_content_generation_runs_tenant_isolation" ON "content_generation_runs"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "content_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "content_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_content_versions_tenant_isolation" ON "content_versions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "content_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "content_templates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_content_templates_tenant_isolation" ON "content_templates"
  USING ("organization_id" IS NULL OR "organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
