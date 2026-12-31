CREATE TYPE "public"."appointment_mode" AS ENUM('phone_call', 'video_meeting', 'in_person');--> statement-breakpoint
CREATE TYPE "public"."appointment_status" AS ENUM('pending_confirmation', 'confirmed', 'completed', 'cancelled', 'no_show', 'rescheduled');--> statement-breakpoint
CREATE TYPE "public"."availability_exception_type" AS ENUM('unavailable', 'holiday', 'leave', 'custom_window', 'closure');--> statement-breakpoint
CREATE TYPE "public"."enquiry_submission_status" AS ENUM('received', 'matched', 'ambiguous_review', 'spam_blocked');--> statement-breakpoint
ALTER TYPE "public"."lead_status" ADD VALUE 'appointment_scheduled' BEFORE 'follow_up';--> statement-breakpoint
ALTER TYPE "public"."lead_status" ADD VALUE 'archived';--> statement-breakpoint
CREATE TABLE "enquiry_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"trust_page_id" uuid NOT NULL,
	"trust_page_version_id" uuid,
	"contact_id" uuid,
	"lead_id" uuid,
	"idempotency_key" text,
	"submitted_name" text NOT NULL,
	"normalized_email" text,
	"normalized_phone" text,
	"preferred_contact_method" text DEFAULT 'phone' NOT NULL,
	"enquiry_category" text NOT NULL,
	"message" text,
	"source" text DEFAULT 'trust_page' NOT NULL,
	"submission_status" "enquiry_submission_status" DEFAULT 'received' NOT NULL,
	"privacy_notice_version" text NOT NULL,
	"marketing_consent_granted" boolean DEFAULT false NOT NULL,
	"attribution" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_enquiry_submissions_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "appointment_management_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appointment_reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"appointment_version_starts_at" timestamp with time zone NOT NULL,
	"offset_minutes" integer NOT NULL,
	"remind_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"notification_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appointment_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"appointment_id" uuid NOT NULL,
	"from_status" "appointment_status",
	"to_status" "appointment_status" NOT NULL,
	"changed_by_user_id" uuid,
	"actor_type" text NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appointment_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"duration_minutes" integer DEFAULT 30 NOT NULL,
	"buffer_before_minutes" integer DEFAULT 0 NOT NULL,
	"buffer_after_minutes" integer DEFAULT 10 NOT NULL,
	"mode" "appointment_mode" DEFAULT 'phone_call' NOT NULL,
	"meeting_instructions" text,
	"min_notice_minutes" integer DEFAULT 120 NOT NULL,
	"max_horizon_days" integer DEFAULT 30 NOT NULL,
	"auto_confirm" boolean DEFAULT true NOT NULL,
	"is_public_bookable" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_appointment_types_org_id" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"appointment_type_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"lead_id" uuid,
	"enquiry_id" uuid,
	"timezone" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"buffered_starts_at" timestamp with time zone NOT NULL,
	"buffered_ends_at" timestamp with time zone NOT NULL,
	"status" "appointment_status" DEFAULT 'confirmed' NOT NULL,
	"booking_source" text DEFAULT 'trust_page' NOT NULL,
	"idempotency_key" text,
	"cancellation_reason" text,
	"cancelled_by_actor_type" text,
	"attribution" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_appointments_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "chk_appointments_valid_range" CHECK ("appointments"."buffered_starts_at" <= "appointments"."starts_at" AND "appointments"."starts_at" < "appointments"."ends_at" AND "appointments"."ends_at" <= "appointments"."buffered_ends_at")
);
--> statement-breakpoint
CREATE TABLE "availability_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"exception_date" text NOT NULL,
	"exception_type" "availability_exception_type" NOT NULL,
	"custom_start_minute" integer,
	"custom_end_minute" integer,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "availability_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"day_of_week" integer NOT NULL,
	"start_minute" integer NOT NULL,
	"end_minute" integer NOT NULL,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"effective_to" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_availability_day_of_week" CHECK ("availability_rules"."day_of_week" >= 0 AND "availability_rules"."day_of_week" <= 6),
	CONSTRAINT "chk_availability_minutes_range" CHECK ("availability_rules"."start_minute" >= 0 AND "availability_rules"."start_minute" < "availability_rules"."end_minute" AND "availability_rules"."end_minute" <= 1440)
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "professional_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "enquiry_category" text;--> statement-breakpoint
ALTER TABLE "enquiry_submissions" ADD CONSTRAINT "enquiry_submissions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enquiry_submissions" ADD CONSTRAINT "enquiry_submissions_trust_page_version_id_trust_page_versions_id_fk" FOREIGN KEY ("trust_page_version_id") REFERENCES "public"."trust_page_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enquiry_submissions" ADD CONSTRAINT "fk_enquiry_submissions_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enquiry_submissions" ADD CONSTRAINT "fk_enquiry_submissions_org_page" FOREIGN KEY ("organization_id","trust_page_id") REFERENCES "public"."trust_pages"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enquiry_submissions" ADD CONSTRAINT "fk_enquiry_submissions_org_contact" FOREIGN KEY ("organization_id","contact_id") REFERENCES "public"."contacts"("organization_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enquiry_submissions" ADD CONSTRAINT "fk_enquiry_submissions_org_lead" FOREIGN KEY ("organization_id","lead_id") REFERENCES "public"."leads"("organization_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_management_tokens" ADD CONSTRAINT "appointment_management_tokens_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_management_tokens" ADD CONSTRAINT "fk_appointment_tokens_org_appt" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointments"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_reminders" ADD CONSTRAINT "appointment_reminders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_reminders" ADD CONSTRAINT "appointment_reminders_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_reminders" ADD CONSTRAINT "fk_appointment_reminders_org_appt" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointments"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_status_history" ADD CONSTRAINT "appointment_status_history_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_status_history" ADD CONSTRAINT "appointment_status_history_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_status_history" ADD CONSTRAINT "fk_appointment_history_org_appt" FOREIGN KEY ("organization_id","appointment_id") REFERENCES "public"."appointments"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_types" ADD CONSTRAINT "appointment_types_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_types" ADD CONSTRAINT "fk_appointment_types_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "fk_appointments_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "fk_appointments_org_type" FOREIGN KEY ("organization_id","appointment_type_id") REFERENCES "public"."appointment_types"("organization_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "fk_appointments_org_contact" FOREIGN KEY ("organization_id","contact_id") REFERENCES "public"."contacts"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "fk_appointments_org_lead" FOREIGN KEY ("organization_id","lead_id") REFERENCES "public"."leads"("organization_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "fk_appointments_org_enquiry" FOREIGN KEY ("organization_id","enquiry_id") REFERENCES "public"."enquiry_submissions"("organization_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availability_exceptions" ADD CONSTRAINT "availability_exceptions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availability_exceptions" ADD CONSTRAINT "fk_availability_exceptions_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availability_rules" ADD CONSTRAINT "availability_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availability_rules" ADD CONSTRAINT "fk_availability_rules_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_enquiry_submissions_org_page_idem" ON "enquiry_submissions" USING btree ("organization_id","trust_page_id","idempotency_key") WHERE "enquiry_submissions"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_enquiry_submissions_org_prof_created" ON "enquiry_submissions" USING btree ("organization_id","professional_id","created_at" DESC);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_appointment_tokens_hash" ON "appointment_management_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "idx_appointment_tokens_org_appt" ON "appointment_management_tokens" USING btree ("organization_id","appointment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_appointment_reminders_version_offset" ON "appointment_reminders" USING btree ("organization_id","appointment_id","appointment_version_starts_at","offset_minutes");--> statement-breakpoint
CREATE INDEX "idx_appointment_reminders_status_remind" ON "appointment_reminders" USING btree ("organization_id","status","remind_at");--> statement-breakpoint
CREATE INDEX "idx_appointment_history_org_appt" ON "appointment_status_history" USING btree ("organization_id","appointment_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_appointment_types_org_prof_slug" ON "appointment_types" USING btree ("organization_id","professional_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_appointments_org_prof_idem" ON "appointments" USING btree ("organization_id","professional_id","idempotency_key") WHERE "appointments"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_appointments_org_prof_range" ON "appointments" USING btree ("organization_id","professional_id","status","buffered_starts_at","buffered_ends_at");--> statement-breakpoint
CREATE INDEX "idx_availability_exceptions_org_prof_date" ON "availability_exceptions" USING btree ("organization_id","professional_id","exception_date");--> statement-breakpoint
CREATE INDEX "idx_availability_rules_org_prof_day" ON "availability_rules" USING btree ("organization_id","professional_id","day_of_week","is_active");--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "fk_leads_org_prof" FOREIGN KEY ("organization_id","professional_id") REFERENCES "public"."professionals"("organization_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_leads_org_prof_status" ON "leads" USING btree ("organization_id","professional_id","status");

--> statement-breakpoint
-- R6 Database-Level Double-Booking Prevention (GiST Exclusion Constraint)
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "excl_appointments_no_overlap"
  EXCLUDE USING gist (
    "professional_id" WITH =,
    tstzrange("buffered_starts_at", "buffered_ends_at", '[)') WITH &&
  )
  WHERE ("status" IN ('pending_confirmation', 'confirmed'));--> statement-breakpoint

-- R6 Database-Level Row Level Security (Fail-Closed Tenant Isolation)
ALTER TABLE "enquiry_submissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "enquiry_submissions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_enquiry_submissions_tenant_isolation" ON "enquiry_submissions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "appointment_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "appointment_types" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_appointment_types_tenant_isolation" ON "appointment_types"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "availability_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "availability_rules" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_availability_rules_tenant_isolation" ON "availability_rules"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "availability_exceptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "availability_exceptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_availability_exceptions_tenant_isolation" ON "availability_exceptions"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "appointments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "appointments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_appointments_tenant_isolation" ON "appointments"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "appointment_status_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "appointment_status_history" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_appointment_status_history_tenant_isolation" ON "appointment_status_history"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "appointment_reminders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "appointment_reminders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_appointment_reminders_tenant_isolation" ON "appointment_reminders"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "appointment_management_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "appointment_management_tokens" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rls_appointment_management_tokens_tenant_isolation" ON "appointment_management_tokens"
  USING ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK ("organization_id" = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
