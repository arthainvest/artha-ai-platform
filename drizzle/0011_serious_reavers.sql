CREATE TYPE "public"."compliance_classification" AS ENUM('green', 'amber', 'red');--> statement-breakpoint
CREATE TYPE "public"."compliance_finding_severity" AS ENUM('info', 'warning', 'blocking');--> statement-breakpoint
CREATE TYPE "public"."compliance_run_status" AS ENUM('completed', 'failed', 'unavailable', 'stale');--> statement-breakpoint
CREATE TYPE "public"."content_review_status" AS ENUM('submitted', 'under_review', 'changes_requested', 'approved', 'rejected', 'withdrawn', 'invalidated');--> statement-breakpoint
CREATE TYPE "public"."publication_auth_status" AS ENUM('authorized', 'revoked', 'expired', 'invalidated');--> statement-breakpoint
CREATE TABLE "compliance_findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"preflight_run_id" uuid NOT NULL,
	"rule_id" text NOT NULL,
	"rule_version" text NOT NULL,
	"category" text NOT NULL,
	"severity" "compliance_finding_severity" NOT NULL,
	"is_blocking" boolean DEFAULT false NOT NULL,
	"affected_field" text NOT NULL,
	"safe_excerpt" text,
	"explanation" text NOT NULL,
	"remediation_guidance" text NOT NULL,
	"source_ref" text,
	"acknowledgement_eligible" boolean DEFAULT false NOT NULL,
	"acknowledged_by" uuid,
	"acknowledged_at" timestamp with time zone,
	"acknowledgement_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compliance_policy_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"policy_key" text NOT NULL,
	"name" text NOT NULL,
	"vertical" "vertical_type" DEFAULT 'mfd' NOT NULL,
	"is_system_baseline" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compliance_policy_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"policy_set_id" uuid NOT NULL,
	"organization_id" uuid,
	"version_number" integer NOT NULL,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"effective_to" timestamp with time zone,
	"rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"provenance" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"content_hash" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compliance_preflight_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"content_project_id" uuid NOT NULL,
	"content_version_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"policy_version_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dependency_fingerprint" text NOT NULL,
	"classification" "compliance_classification" NOT NULL,
	"execution_status" "compliance_run_status" NOT NULL,
	"safe_reason_code" text,
	"advisory_ai_used" boolean DEFAULT false NOT NULL,
	"advisory_model" text,
	"idempotency_key" text,
	"requested_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_compliance_preflight_runs_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "content_publication_authorizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"content_project_id" uuid NOT NULL,
	"content_version_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"review_request_id" uuid NOT NULL,
	"review_decision_id" uuid NOT NULL,
	"preflight_run_id" uuid NOT NULL,
	"channel" "channel_type" NOT NULL,
	"status" "publication_auth_status" DEFAULT 'authorized' NOT NULL,
	"authorized_by" uuid NOT NULL,
	"authorized_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_by" uuid,
	"revoked_at" timestamp with time zone,
	"invalidation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_review_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"review_request_id" uuid NOT NULL,
	"content_version_id" uuid NOT NULL,
	"reviewer_user_id" uuid NOT NULL,
	"decision" "content_review_status" NOT NULL,
	"comment" text NOT NULL,
	"dependency_fingerprint" text NOT NULL,
	"policy_version_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_content_review_decisions_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "content_review_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"content_project_id" uuid NOT NULL,
	"content_version_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"preflight_run_id" uuid NOT NULL,
	"submitted_by" uuid NOT NULL,
	"assigned_reviewer_id" uuid,
	"status" "content_review_status" DEFAULT 'submitted' NOT NULL,
	"target_channel" "channel_type" DEFAULT 'website' NOT NULL,
	"submission_note" text,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_content_review_requests_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "compliance_findings" ADD CONSTRAINT "compliance_findings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_findings" ADD CONSTRAINT "compliance_findings_acknowledged_by_users_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_findings" ADD CONSTRAINT "fk_compliance_findings_org_run" FOREIGN KEY ("organization_id","preflight_run_id") REFERENCES "public"."compliance_preflight_runs"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_policy_sets" ADD CONSTRAINT "compliance_policy_sets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_policy_sets" ADD CONSTRAINT "compliance_policy_sets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_policy_versions" ADD CONSTRAINT "compliance_policy_versions_policy_set_id_compliance_policy_sets_id_fk" FOREIGN KEY ("policy_set_id") REFERENCES "public"."compliance_policy_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_policy_versions" ADD CONSTRAINT "compliance_policy_versions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_policy_versions" ADD CONSTRAINT "compliance_policy_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_preflight_runs" ADD CONSTRAINT "compliance_preflight_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_preflight_runs" ADD CONSTRAINT "compliance_preflight_runs_content_version_id_content_versions_id_fk" FOREIGN KEY ("content_version_id") REFERENCES "public"."content_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_preflight_runs" ADD CONSTRAINT "compliance_preflight_runs_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_preflight_runs" ADD CONSTRAINT "fk_compliance_preflight_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_preflight_runs" ADD CONSTRAINT "fk_compliance_preflight_org_proj" FOREIGN KEY ("organization_id","content_project_id") REFERENCES "public"."content_projects"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" ADD CONSTRAINT "content_publication_authorizations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" ADD CONSTRAINT "content_publication_authorizations_content_version_id_content_versions_id_fk" FOREIGN KEY ("content_version_id") REFERENCES "public"."content_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" ADD CONSTRAINT "content_publication_authorizations_authorized_by_users_id_fk" FOREIGN KEY ("authorized_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" ADD CONSTRAINT "content_publication_authorizations_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" ADD CONSTRAINT "fk_content_pub_auth_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" ADD CONSTRAINT "fk_content_pub_auth_org_proj" FOREIGN KEY ("organization_id","content_project_id") REFERENCES "public"."content_projects"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" ADD CONSTRAINT "fk_content_pub_auth_org_req" FOREIGN KEY ("organization_id","review_request_id") REFERENCES "public"."content_review_requests"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" ADD CONSTRAINT "fk_content_pub_auth_org_dec" FOREIGN KEY ("organization_id","review_decision_id") REFERENCES "public"."content_review_decisions"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" ADD CONSTRAINT "fk_content_pub_auth_org_run" FOREIGN KEY ("organization_id","preflight_run_id") REFERENCES "public"."compliance_preflight_runs"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_decisions" ADD CONSTRAINT "content_review_decisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_decisions" ADD CONSTRAINT "content_review_decisions_content_version_id_content_versions_id_fk" FOREIGN KEY ("content_version_id") REFERENCES "public"."content_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_decisions" ADD CONSTRAINT "content_review_decisions_reviewer_user_id_users_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_decisions" ADD CONSTRAINT "fk_content_review_decisions_org_req" FOREIGN KEY ("organization_id","review_request_id") REFERENCES "public"."content_review_requests"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_requests" ADD CONSTRAINT "content_review_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_requests" ADD CONSTRAINT "content_review_requests_content_version_id_content_versions_id_fk" FOREIGN KEY ("content_version_id") REFERENCES "public"."content_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_requests" ADD CONSTRAINT "content_review_requests_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_requests" ADD CONSTRAINT "content_review_requests_assigned_reviewer_id_users_id_fk" FOREIGN KEY ("assigned_reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_requests" ADD CONSTRAINT "fk_content_review_requests_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_requests" ADD CONSTRAINT "fk_content_review_requests_org_proj" FOREIGN KEY ("organization_id","content_project_id") REFERENCES "public"."content_projects"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_review_requests" ADD CONSTRAINT "fk_content_review_requests_org_run" FOREIGN KEY ("organization_id","preflight_run_id") REFERENCES "public"."compliance_preflight_runs"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_compliance_findings_org_run" ON "compliance_findings" USING btree ("organization_id","preflight_run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_compliance_policy_sets_org_key" ON "compliance_policy_sets" USING btree ("organization_id","policy_key");--> statement-breakpoint
CREATE INDEX "idx_compliance_policy_sets_vertical_active" ON "compliance_policy_sets" USING btree ("vertical","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_compliance_policy_versions_set_ver" ON "compliance_policy_versions" USING btree ("policy_set_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_compliance_policy_versions_org_active" ON "compliance_policy_versions" USING btree ("organization_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_compliance_preflight_org_ver_idem" ON "compliance_preflight_runs" USING btree ("organization_id","content_version_id","idempotency_key") WHERE "compliance_preflight_runs"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_compliance_preflight_org_ver_created" ON "compliance_preflight_runs" USING btree ("organization_id","content_version_id","created_at" DESC);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_content_pub_auth_active_ver_chan" ON "content_publication_authorizations" USING btree ("organization_id","content_version_id","channel") WHERE "content_publication_authorizations"."status" = 'authorized';--> statement-breakpoint
CREATE INDEX "idx_content_pub_auth_org_proj_status" ON "content_publication_authorizations" USING btree ("organization_id","content_project_id","status");--> statement-breakpoint
CREATE INDEX "idx_content_review_decisions_org_req" ON "content_review_decisions" USING btree ("organization_id","review_request_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_content_review_active_version" ON "content_review_requests" USING btree ("organization_id","content_version_id") WHERE "content_review_requests"."status" IN ('submitted', 'under_review');--> statement-breakpoint
CREATE INDEX "idx_content_review_requests_org_status" ON "content_review_requests" USING btree ("organization_id","status","submitted_at");

--> statement-breakpoint
-- R5 Database-Level Row Level Security (Fail-Closed Tenant Isolation)
ALTER TABLE "compliance_policy_sets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "compliance_policy_sets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_compliance_policy_sets_tenant_isolation" ON "compliance_policy_sets"
  USING ("organization_id" IS NULL OR "organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "compliance_policy_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "compliance_policy_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_compliance_policy_versions_tenant_isolation" ON "compliance_policy_versions"
  USING ("organization_id" IS NULL OR "organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "compliance_preflight_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "compliance_preflight_runs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_compliance_preflight_runs_tenant_isolation" ON "compliance_preflight_runs"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "compliance_findings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "compliance_findings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_compliance_findings_tenant_isolation" ON "compliance_findings"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "content_review_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "content_review_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_content_review_requests_tenant_isolation" ON "content_review_requests"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "content_review_decisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "content_review_decisions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_content_review_decisions_tenant_isolation" ON "content_review_decisions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "content_publication_authorizations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "content_publication_authorizations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_content_publication_authorizations_tenant_isolation" ON "content_publication_authorizations"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
