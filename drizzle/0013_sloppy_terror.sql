CREATE TYPE "public"."analytics_event_source" AS ENUM('public_client', 'server_interaction', 'server_authoritative');--> statement-breakpoint
CREATE TYPE "public"."attribution_model" AS ENUM('first_touch', 'last_touch');--> statement-breakpoint
CREATE TYPE "public"."campaign_status" AS ENUM('draft', 'active', 'paused', 'archived');--> statement-breakpoint
CREATE TYPE "public"."growth_report_status" AS ENUM('generating', 'completed', 'failed');--> statement-breakpoint
CREATE TABLE "analytics_daily_rollups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"bucket_date" text NOT NULL,
	"metric_key" text NOT NULL,
	"metric_value" integer DEFAULT 0 NOT NULL,
	"campaign_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analytics_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"trust_page_id" uuid,
	"trust_page_version_id" uuid,
	"campaign_id" uuid,
	"campaign_link_id" uuid,
	"content_version_id" uuid,
	"session_id" uuid,
	"resource_type" text,
	"resource_id" text,
	"event_type" text NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"source_class" "analytics_event_source" NOT NULL,
	"idempotency_key" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analytics_processing_checkpoints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"processor_key" text NOT NULL,
	"last_processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_event_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "analytics_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"session_token_hash" text NOT NULL,
	"first_touch_source" text DEFAULT 'direct_or_unknown' NOT NULL,
	"first_touch_campaign_id" uuid,
	"first_touch_link_id" uuid,
	"first_touch_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_touch_source" text DEFAULT 'direct_or_unknown' NOT NULL,
	"last_touch_campaign_id" uuid,
	"last_touch_link_id" uuid,
	"last_touch_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attribution_touches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"model" "attribution_model" NOT NULL,
	"source_classification" text DEFAULT 'direct_or_unknown' NOT NULL,
	"campaign_id" uuid,
	"campaign_link_id" uuid,
	"content_version_id" uuid,
	"confidence" text DEFAULT 'direct_or_unknown' NOT NULL,
	"touched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaign_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"short_code" text NOT NULL,
	"destination_type" text DEFAULT 'trust_page' NOT NULL,
	"trust_page_id" uuid,
	"content_version_id" uuid,
	"cta_type" text,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"utm_content" text,
	"utm_term" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_campaign_links_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"channel" "channel_type" DEFAULT 'other' NOT NULL,
	"status" "campaign_status" DEFAULT 'draft' NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"content_version_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_campaigns_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "monthly_growth_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"report_month" text NOT NULL,
	"reporting_timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"version_number" integer DEFAULT 1 NOT NULL,
	"status" "growth_report_status" DEFAULT 'completed' NOT NULL,
	"metric_definition_version" text DEFAULT 'v1' NOT NULL,
	"data_freshness_at" timestamp with time zone DEFAULT now() NOT NULL,
	"report_payload" jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"generated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analytics_daily_rollups" ADD CONSTRAINT "analytics_daily_rollups_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_daily_rollups" ADD CONSTRAINT "fk_analytics_rollups_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_trust_page_version_id_trust_page_versions_id_fk" FOREIGN KEY ("trust_page_version_id") REFERENCES "public"."trust_page_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_content_version_id_content_versions_id_fk" FOREIGN KEY ("content_version_id") REFERENCES "public"."content_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_events" ADD CONSTRAINT "fk_analytics_events_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_processing_checkpoints" ADD CONSTRAINT "analytics_processing_checkpoints_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_sessions" ADD CONSTRAINT "analytics_sessions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_sessions" ADD CONSTRAINT "fk_analytics_sessions_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attribution_touches" ADD CONSTRAINT "attribution_touches_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attribution_touches" ADD CONSTRAINT "fk_attribution_touches_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_content_version_id_content_versions_id_fk" FOREIGN KEY ("content_version_id") REFERENCES "public"."content_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "fk_campaign_links_org_campaign" FOREIGN KEY ("organization_id","campaign_id") REFERENCES "public"."campaigns"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "fk_campaign_links_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_links" ADD CONSTRAINT "fk_campaign_links_org_page" FOREIGN KEY ("organization_id","trust_page_id") REFERENCES "public"."trust_pages"("organization_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_content_version_id_content_versions_id_fk" FOREIGN KEY ("content_version_id") REFERENCES "public"."content_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "fk_campaigns_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_growth_reports" ADD CONSTRAINT "monthly_growth_reports_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_growth_reports" ADD CONSTRAINT "monthly_growth_reports_generated_by_users_id_fk" FOREIGN KEY ("generated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_growth_reports" ADD CONSTRAINT "fk_monthly_growth_reports_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_analytics_rollups_bucket" ON "analytics_daily_rollups" USING btree ("organization_id","professional_id","bucket_date","metric_key",COALESCE("campaign_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE UNIQUE INDEX "uq_analytics_events_org_idem" ON "analytics_events" USING btree ("organization_id","idempotency_key") WHERE "analytics_events"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_analytics_events_org_prof_type_time" ON "analytics_events" USING btree ("organization_id","professional_id","event_type","occurred_at");--> statement-breakpoint
CREATE INDEX "idx_analytics_events_campaign_time" ON "analytics_events" USING btree ("organization_id","campaign_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_analytics_checkpoints_org_key" ON "analytics_processing_checkpoints" USING btree ("organization_id","processor_key");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_analytics_sessions_org_token" ON "analytics_sessions" USING btree ("organization_id","session_token_hash");--> statement-breakpoint
CREATE INDEX "idx_analytics_sessions_expires" ON "analytics_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_attribution_touches_subject_model" ON "attribution_touches" USING btree ("organization_id","subject_type","subject_id","model");--> statement-breakpoint
CREATE INDEX "idx_attribution_touches_campaign" ON "attribution_touches" USING btree ("organization_id","campaign_id","model");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_campaign_links_short_code" ON "campaign_links" USING btree ("short_code");--> statement-breakpoint
CREATE INDEX "idx_campaigns_org_prof_status" ON "campaigns" USING btree ("organization_id","professional_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_monthly_growth_reports_prof_month_ver" ON "monthly_growth_reports" USING btree ("organization_id","professional_id","report_month","version_number");

--> statement-breakpoint
-- R7 Database-Level Row Level Security (Fail-Closed Tenant Isolation)
ALTER TABLE "campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "campaigns" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_campaigns_tenant_isolation" ON "campaigns"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "campaign_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "campaign_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_campaign_links_tenant_isolation" ON "campaign_links"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "analytics_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "analytics_sessions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_analytics_sessions_tenant_isolation" ON "analytics_sessions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "analytics_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "analytics_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_analytics_events_tenant_isolation" ON "analytics_events"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "attribution_touches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "attribution_touches" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_attribution_touches_tenant_isolation" ON "attribution_touches"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "analytics_daily_rollups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "analytics_daily_rollups" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_analytics_daily_rollups_tenant_isolation" ON "analytics_daily_rollups"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "monthly_growth_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "monthly_growth_reports" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_monthly_growth_reports_tenant_isolation" ON "monthly_growth_reports"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "analytics_processing_checkpoints" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "analytics_processing_checkpoints" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_analytics_checkpoints_tenant_isolation" ON "analytics_processing_checkpoints"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
