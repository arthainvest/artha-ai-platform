CREATE TYPE "public"."trust_page_status" AS ENUM('draft', 'published', 'unpublished', 'suspended', 'archived');--> statement-breakpoint
CREATE TABLE "trust_page_slug_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"trust_page_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trust_page_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"trust_page_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"slug" text NOT NULL,
	"snapshot_data" jsonb NOT NULL,
	"dependencies" jsonb NOT NULL,
	"snapshot_hash" text NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unpublished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trust_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"public_id" text NOT NULL,
	"status" "trust_page_status" DEFAULT 'draft' NOT NULL,
	"current_draft_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"draft_revision" integer DEFAULT 1 NOT NULL,
	"published_version_id" uuid,
	"widget_config_id" uuid,
	"created_by" uuid,
	"updated_by" uuid,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_trust_pages_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "trust_page_slug_history" ADD CONSTRAINT "trust_page_slug_history_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_page_slug_history" ADD CONSTRAINT "fk_trust_page_slug_history_org_page" FOREIGN KEY ("organization_id","trust_page_id") REFERENCES "public"."trust_pages"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_page_versions" ADD CONSTRAINT "trust_page_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_page_versions" ADD CONSTRAINT "trust_page_versions_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_page_versions" ADD CONSTRAINT "fk_trust_page_versions_org_page" FOREIGN KEY ("organization_id","trust_page_id") REFERENCES "public"."trust_pages"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_pages" ADD CONSTRAINT "trust_pages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_pages" ADD CONSTRAINT "trust_pages_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_pages" ADD CONSTRAINT "trust_pages_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_pages" ADD CONSTRAINT "fk_trust_pages_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_trust_page_slug_history_slug" ON "trust_page_slug_history" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_trust_page_versions_page_ver" ON "trust_page_versions" USING btree ("trust_page_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_trust_page_versions_org_page" ON "trust_page_versions" USING btree ("organization_id","trust_page_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_trust_pages_slug" ON "trust_pages" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_trust_pages_public_id" ON "trust_pages" USING btree ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_trust_pages_org_prof_active" ON "trust_pages" USING btree ("organization_id","professional_id") WHERE "trust_pages"."status" != 'archived';--> statement-breakpoint
CREATE INDEX "idx_trust_pages_status" ON "trust_pages" USING btree ("status");

--> statement-breakpoint
-- R3 Database-Level Row Level Security (Fail-Closed Tenant Isolation)
ALTER TABLE "trust_pages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_pages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_trust_pages_tenant_isolation" ON "trust_pages"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "trust_page_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_page_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_trust_page_versions_tenant_isolation" ON "trust_page_versions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "trust_page_slug_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trust_page_slug_history" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_trust_page_slug_history_tenant_isolation" ON "trust_page_slug_history"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
