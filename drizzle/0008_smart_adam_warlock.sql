CREATE TYPE "public"."brand_asset_status" AS ENUM('uploaded', 'approved', 'revoked', 'archived');--> statement-breakpoint
CREATE TYPE "public"."brand_asset_type" AS ENUM('business_logo', 'profile_photo', 'brand_illustration', 'banner_image', 'brand_guideline_pdf', 'content_reference');--> statement-breakpoint
CREATE TYPE "public"."brand_fact_type" AS ENUM('years_of_experience', 'business_established', 'specialization', 'service_area', 'service', 'language', 'education', 'award', 'achievement', 'positioning_statement', 'approved_cta', 'clients_served', 'aum_claim');--> statement-breakpoint
CREATE TYPE "public"."credential_lifecycle" AS ENUM('draft', 'submitted', 'under_review', 'active', 'rejected', 'expired', 'revoked', 'archived');--> statement-breakpoint
CREATE TYPE "public"."credential_type" AS ENUM('amfi_arn', 'euin', 'nism_va', 'registration', 'certification', 'other');--> statement-breakpoint
CREATE TYPE "public"."credential_verification" AS ENUM('self_reported', 'submitted', 'under_review', 'internally_approved', 'independently_verified', 'rejected', 'expired', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."disclosure_category" AS ENUM('general_business', 'educational_content', 'professional_registration', 'product_related', 'channel_specific', 'vertical_specific');--> statement-breakpoint
CREATE TYPE "public"."trust_item_version_status" AS ENUM('draft', 'submitted', 'approved', 'rejected', 'superseded', 'withdrawn');--> statement-breakpoint
CREATE TABLE "approved_brand_facts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"fact_type" "brand_fact_type" NOT NULL,
	"is_sensitive_claim" boolean DEFAULT false NOT NULL,
	"current_draft_version_id" uuid,
	"approved_version_id" uuid,
	"status" text DEFAULT 'draft' NOT NULL,
	"public_visibility" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_brand_facts_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "brand_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"asset_type" "brand_asset_type" NOT NULL,
	"storage_provider" text NOT NULL,
	"storage_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" integer NOT NULL,
	"sha256_hash" text NOT NULL,
	"width_px" integer,
	"height_px" integer,
	"alt_text" text,
	"status" "brand_asset_status" DEFAULT 'uploaded' NOT NULL,
	"public_eligible" boolean DEFAULT false NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_by" uuid,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "brand_fact_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"fact_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"status" "trust_item_version_status" DEFAULT 'draft' NOT NULL,
	"structured_value" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"display_value" text NOT NULL,
	"evidence_reference" text,
	"source" text NOT NULL,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"effective_to" timestamp with time zone,
	"content_hash" text NOT NULL,
	"created_by" uuid,
	"submitted_by" uuid,
	"reviewed_by" uuid,
	"review_reason" text,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credential_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"credential_id" uuid NOT NULL,
	"storage_provider" text NOT NULL,
	"storage_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" integer NOT NULL,
	"sha256_hash" text NOT NULL,
	"status" text DEFAULT 'attached' NOT NULL,
	"uploaded_by" uuid,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credential_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"credential_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"status" "trust_item_version_status" DEFAULT 'draft' NOT NULL,
	"credential_identifier" text NOT NULL,
	"issuing_authority" text NOT NULL,
	"title" text NOT NULL,
	"holder_name" text NOT NULL,
	"issued_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"content_hash" text NOT NULL,
	"created_by" uuid,
	"submitted_by" uuid,
	"reviewed_by" uuid,
	"review_reason" text,
	"verification_method" text,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"credential_type" "credential_type" NOT NULL,
	"current_draft_version_id" uuid,
	"approved_version_id" uuid,
	"lifecycle_status" "credential_lifecycle" DEFAULT 'draft' NOT NULL,
	"verification_status" "credential_verification" DEFAULT 'self_reported' NOT NULL,
	"public_visibility" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"revoked_at" timestamp with time zone,
	"revocation_reason" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_credentials_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "disclosure_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"disclosure_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"status" "trust_item_version_status" DEFAULT 'draft' NOT NULL,
	"title" text NOT NULL,
	"disclosure_text" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"applicable_vertical" "vertical_type" NOT NULL,
	"content_category" text,
	"applicable_channel" "channel_type",
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"effective_to" timestamp with time zone,
	"content_hash" text NOT NULL,
	"created_by" uuid,
	"submitted_by" uuid,
	"reviewed_by" uuid,
	"review_reason" text,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "disclosures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"category" "disclosure_category" NOT NULL,
	"current_draft_version_id" uuid,
	"approved_version_id" uuid,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_disclosures_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "testimonials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"testimonial_text" text NOT NULL,
	"display_attribution" text NOT NULL,
	"source" text NOT NULL,
	"consent_evidence_ref" text NOT NULL,
	"status" "trust_item_version_status" DEFAULT 'draft' NOT NULL,
	"public_visibility" boolean DEFAULT false NOT NULL,
	"submitted_by" uuid,
	"reviewed_by" uuid,
	"review_reason" text,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"withdrawn_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "approved_brand_facts" ADD CONSTRAINT "approved_brand_facts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approved_brand_facts" ADD CONSTRAINT "approved_brand_facts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approved_brand_facts" ADD CONSTRAINT "fk_brand_facts_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_assets" ADD CONSTRAINT "brand_assets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_assets" ADD CONSTRAINT "brand_assets_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_assets" ADD CONSTRAINT "brand_assets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_assets" ADD CONSTRAINT "fk_brand_assets_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_fact_versions" ADD CONSTRAINT "brand_fact_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_fact_versions" ADD CONSTRAINT "brand_fact_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_fact_versions" ADD CONSTRAINT "brand_fact_versions_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_fact_versions" ADD CONSTRAINT "brand_fact_versions_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_fact_versions" ADD CONSTRAINT "fk_brand_fact_versions_org_fact" FOREIGN KEY ("organization_id","fact_id") REFERENCES "public"."approved_brand_facts"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_evidence" ADD CONSTRAINT "credential_evidence_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_evidence" ADD CONSTRAINT "credential_evidence_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_evidence" ADD CONSTRAINT "fk_credential_evidence_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_evidence" ADD CONSTRAINT "fk_credential_evidence_org_cred" FOREIGN KEY ("organization_id","credential_id") REFERENCES "public"."credentials"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_versions" ADD CONSTRAINT "credential_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_versions" ADD CONSTRAINT "credential_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_versions" ADD CONSTRAINT "credential_versions_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_versions" ADD CONSTRAINT "credential_versions_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_versions" ADD CONSTRAINT "fk_credential_versions_org_cred" FOREIGN KEY ("organization_id","credential_id") REFERENCES "public"."credentials"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credentials" ADD CONSTRAINT "fk_credentials_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclosure_versions" ADD CONSTRAINT "disclosure_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclosure_versions" ADD CONSTRAINT "disclosure_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclosure_versions" ADD CONSTRAINT "disclosure_versions_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclosure_versions" ADD CONSTRAINT "disclosure_versions_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclosure_versions" ADD CONSTRAINT "fk_disclosure_versions_org_disc" FOREIGN KEY ("organization_id","disclosure_id") REFERENCES "public"."disclosures"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclosures" ADD CONSTRAINT "disclosures_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclosures" ADD CONSTRAINT "disclosures_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disclosures" ADD CONSTRAINT "fk_disclosures_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "testimonials" ADD CONSTRAINT "testimonials_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "testimonials" ADD CONSTRAINT "testimonials_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "testimonials" ADD CONSTRAINT "testimonials_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "testimonials" ADD CONSTRAINT "testimonials_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "testimonials" ADD CONSTRAINT "fk_testimonials_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_brand_facts_org_prof_type" ON "approved_brand_facts" USING btree ("organization_id","professional_id","fact_type");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_brand_assets_org_storage_key" ON "brand_assets" USING btree ("organization_id","storage_key");--> statement-breakpoint
CREATE INDEX "idx_brand_assets_org_prof_type" ON "brand_assets" USING btree ("organization_id","professional_id","asset_type","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_brand_fact_versions_fact_ver" ON "brand_fact_versions" USING btree ("fact_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_credential_evidence_org_cred" ON "credential_evidence" USING btree ("organization_id","credential_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_credential_versions_cred_ver" ON "credential_versions" USING btree ("credential_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_credential_versions_org_expires" ON "credential_versions" USING btree ("organization_id","expires_at");--> statement-breakpoint
CREATE INDEX "idx_credentials_org_prof_status" ON "credentials" USING btree ("organization_id","professional_id","lifecycle_status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_disclosure_versions_disc_ver" ON "disclosure_versions" USING btree ("disclosure_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_disclosures_org_prof_cat" ON "disclosures" USING btree ("organization_id","professional_id","category");--> statement-breakpoint
CREATE INDEX "idx_testimonials_org_prof_status" ON "testimonials" USING btree ("organization_id","professional_id","status");

--> statement-breakpoint
-- R2 Database-Level Row Level Security (Fail-Closed Tenant Isolation)
ALTER TABLE "credentials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "credentials" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_credentials_tenant_isolation" ON "credentials"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "credential_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "credential_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_credential_versions_tenant_isolation" ON "credential_versions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "credential_evidence" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "credential_evidence" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_credential_evidence_tenant_isolation" ON "credential_evidence"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "disclosures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "disclosures" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_disclosures_tenant_isolation" ON "disclosures"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "disclosure_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "disclosure_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_disclosure_versions_tenant_isolation" ON "disclosure_versions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "approved_brand_facts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "approved_brand_facts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_approved_brand_facts_tenant_isolation" ON "approved_brand_facts"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "brand_fact_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brand_fact_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_brand_fact_versions_tenant_isolation" ON "brand_fact_versions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "testimonials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "testimonials" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_testimonials_tenant_isolation" ON "testimonials"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "brand_assets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brand_assets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_brand_assets_tenant_isolation" ON "brand_assets"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
