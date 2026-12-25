CREATE TYPE "public"."automation_action_run_status" AS ENUM('pending', 'running', 'succeeded', 'failed', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."domain_event_status" AS ENUM('pending', 'processing', 'processed', 'retry_scheduled', 'failed', 'dead_letter');--> statement-breakpoint
ALTER TYPE "public"."automation_run_status" ADD VALUE 'skipped' BEFORE 'failed';--> statement-breakpoint
ALTER TYPE "public"."automation_run_status" ADD VALUE 'retry_scheduled' BEFORE 'failed';--> statement-breakpoint
CREATE TABLE "domain_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"actor_type" text DEFAULT 'user' NOT NULL,
	"actor_user_id" uuid,
	"correlation_id" text NOT NULL,
	"causation_id" text,
	"origin" text DEFAULT 'api' NOT NULL,
	"chain_depth" integer DEFAULT 0 NOT NULL,
	"status" "domain_event_status" DEFAULT 'pending' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_expires_at" timestamp with time zone,
	"lease_token" text,
	"processed_at" timestamp with time zone,
	"last_error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_domain_events_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "chk_domain_events_chain_depth" CHECK ("domain_events"."chain_depth" >= 0)
);
--> statement-breakpoint
CREATE TABLE "automation_action_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"automation_run_id" uuid NOT NULL,
	"action_index" integer NOT NULL,
	"action_type" text NOT NULL,
	"action_idempotency_key" text NOT NULL,
	"status" "automation_action_run_status" DEFAULT 'pending' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"result_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_automation_action_runs_index_non_negative" CHECK ("automation_action_runs"."action_index" >= 0)
);
--> statement-breakpoint
ALTER TABLE "automation_rules" ALTER COLUMN "conditions" SET DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "next_run_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "last_scheduled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_rules" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "rule_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "rule_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "triggering_event_id" uuid;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "attempt_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "next_retry_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "lease_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "lease_token" text;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD COLUMN "safe_error_code" text;--> statement-breakpoint
ALTER TABLE "follow_up_tasks" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "domain_events" ADD CONSTRAINT "domain_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain_events" ADD CONSTRAINT "domain_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_action_runs" ADD CONSTRAINT "automation_action_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_action_runs" ADD CONSTRAINT "fk_automation_action_runs_org_run" FOREIGN KEY ("organization_id","automation_run_id") REFERENCES "public"."automation_runs"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_domain_events_claim" ON "domain_events" USING btree ("status","available_at","lease_expires_at");--> statement-breakpoint
CREATE INDEX "idx_domain_events_org_type_created" ON "domain_events" USING btree ("organization_id","event_type","created_at");--> statement-breakpoint
CREATE INDEX "idx_domain_events_org_correlation" ON "domain_events" USING btree ("organization_id","correlation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_automation_action_runs_run_idx" ON "automation_action_runs" USING btree ("automation_run_id","action_index");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_automation_action_runs_org_idempotency" ON "automation_action_runs" USING btree ("organization_id","action_idempotency_key");--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_triggering_event_id_domain_events_id_fk" FOREIGN KEY ("triggering_event_id") REFERENCES "public"."domain_events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_automation_rules_schedule_due" ON "automation_rules" USING btree ("status","next_run_at") WHERE "automation_rules"."next_run_at" IS NOT NULL AND "automation_rules"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_automation_runs_retry_claim" ON "automation_runs" USING btree ("status","next_retry_at","lease_expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_follow_up_tasks_org_idempotency" ON "follow_up_tasks" USING btree ("organization_id","idempotency_key") WHERE "follow_up_tasks"."idempotency_key" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "uq_automation_runs_org_id" UNIQUE("organization_id","id");--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "chk_automation_rules_version_positive" CHECK ("automation_rules"."version" >= 1);