# Database Migrations Guide

## Migration Output Directory

Versioned SQL migrations and Drizzle snapshots are stored in:

- `drizzle/`

This directory is tracked in Git. Never edit or delete already-applied migration files.

## Generating Migrations (Offline)

`drizzle-kit generate` inspects `src/db/schema/index.ts` and generates SQL migrations in `drizzle/` without requiring a live PostgreSQL connection:

```bash
pnpm db:generate
```

To validate schema/migration consistency offline:

```bash
pnpm db:check
```

## Applying Migrations

Applying migrations requires a valid `DATABASE_URL` in `.env.local` (or the environment):

```bash
pnpm db:migrate
```

### Neon PostgreSQL & pgvector Requirement

Migration `drizzle/0003_absurd_vermin.sql` prepends:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

before adding `knowledge_chunks.embedding vector(1536)` and `idx_knowledge_chunks_content_fts` (GIN full-text index). Ensure the target PostgreSQL/Neon database user has permission to enable the `vector` extension.

Migration `drizzle/0004_easy_mikhail_rasputin.sql` adds `domain_events` (transactional outbox), `automation_action_runs` (action-level idempotency), rule versioning/scheduling columns on `automation_rules` / `automation_runs`, and `follow_up_tasks.idempotency_key`.

Migration `drizzle/0005_productive_donald_blake.sql` adds `task_reminders`, `notifications`, `notification_preferences`, `notification_deliveries`, lifecycle columns on `follow_up_tasks`, and `consent_records.recorded_by_user_id`.

Migration `drizzle/0006_perfect_prima.sql` adds `rate_limits`, `processed_webhook_events`, `ai_execution_runs`, `widget_configs`, and `widget_sessions`.

Migration `drizzle/0007_good_misty_knight.sql` adds `professionals`, `brand_passports`, `brand_passport_versions`, and fail-closed PostgreSQL Row Level Security (RLS) policies on those tables.

Migration `drizzle/0008_smart_adam_warlock.sql` adds `credentials`, `credential_versions`, `credential_evidence`, `disclosures`, `disclosure_versions`, `approved_brand_facts`, `brand_fact_versions`, `testimonials`, `brand_assets`, and fail-closed RLS policies on all 9 tables.

Migration `drizzle/0009_demonic_purple_man.sql` adds `trust_pages`, `trust_page_versions`, `trust_page_slug_history`, and fail-closed RLS policies on all 3 tables.

Migration `drizzle/0010_lonely_butterfly.sql` adds `content_templates`, `content_projects`, `content_generation_runs`, `content_versions`, and fail-closed RLS policies on all 4 tables.

Migration `drizzle/0011_serious_reavers.sql` adds `compliance_policy_sets`, `compliance_policy_versions`, `compliance_preflight_runs`, `compliance_findings`, `content_review_requests`, `content_review_decisions`, `content_publication_authorizations`, and fail-closed RLS policies on all 7 tables.

Migration `drizzle/0012_worried_jigsaw.sql` extends `leads` and `lead_status`, adds `enquiry_submissions`, `appointment_types`, `availability_rules`, `availability_exceptions`, `appointments` (with `btree_gist` exclusion constraint `excl_appointments_no_overlap`), `appointment_status_history`, `appointment_reminders`, `appointment_management_tokens`, and fail-closed RLS policies on all 8 tables.

Migration `drizzle/0013_sloppy_terror.sql` adds `campaigns`, `campaign_links`, `analytics_sessions`, `analytics_events`, `attribution_touches`, `analytics_daily_rollups`, `monthly_growth_reports`, `analytics_processing_checkpoints`, and fail-closed RLS policies on all 8 tables.

Migration `drizzle/0014_medical_trish_tilby.sql` adds `platform_memberships`, `platform_review_assignments`, `platform_administrative_actions`, `organization_feature_entitlements`, `automation_templates`, and platform/tenant RLS policies on all 5 tables.

In `.env.local`:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
TEST_DATABASE_URL=postgresql://USER:PASSWORD@HOST/TEST_DATABASE?sslmode=require
```

## Safety Rules for Future Migrations

1. Always generate versioned migrations with `pnpm db:generate`; do not use `pnpm db:push` as a substitute for production migrations.
2. Review generated SQL in `drizzle/` before applying it.
3. Never run migrations against production without a backup and explicit review.
4. Never commit `.env` or `.env.local`.

