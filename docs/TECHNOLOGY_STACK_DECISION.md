# Technology Stack Decision & Reconciliation (Phase R0)

## Context
- **Client Preferences:** Next.js/React, Supabase PostgreSQL, Supabase Auth, Row Level Security (RLS), Netlify, n8n, LLM/vision APIs, Canva, WhatsApp Cloud API, Razorpay.
- **Existing Codebase (B0–B9):** Next.js 16 App Router, Neon PostgreSQL + `pgvector`, Drizzle ORM, Clerk Auth, custom PostgreSQL-backed automation & notification workers, Anthropic Claude, OpenAI embeddings, Resend, Docker, GitHub Actions.
- **Budget Constraint:** ₹20,000–₹25,000 initial budget.

## Options Evaluated

### Option A: Retain Existing Core Stack + Add PostgreSQL RLS (Recommended Default)
- **Stack:** Next.js 16 + Drizzle ORM + Neon (or Supabase PostgreSQL) + Clerk + existing durable workers + Anthropic/OpenAI + Resend.
- **Effort & Reuse:** Highest reuse (~100% of B0–B9 preserved); zero auth/worker rewrite cost; fits ₹20k–₹25k budget.
- **Security & RLS:** PostgreSQL RLS works identically on Neon or Supabase Postgres via non-bypass DB role + `SET LOCAL app.current_org_id`.
- **Risks:** Diverges from client's named preference for Supabase Auth and n8n unless confirmed.

### Option B: Partial Alignment (Supabase PostgreSQL + Existing Drizzle/Clerk/Workers)
- **Stack:** Point `DATABASE_URL` to Supabase PostgreSQL (with `pgvector` and RLS) while retaining Drizzle, Clerk, and existing workers; optionally host web on Vercel/Netlify and workers on Railway/Fly.
- **Effort & Reuse:** Low migration effort (standard PostgreSQL connection string swap), satisfies Supabase DB + RLS preference, preserves B0–B9 auth and workers.
- **Risks:** Two-vendor auth/DB split (Clerk + Supabase DB) requires maintaining Clerk JWT -> local `users` sync (already built).

### Option C: Full Client-Preferred Stack Migration (Supabase Auth + n8n + Netlify)
- **Stack:** Replace Clerk with Supabase Auth, replace B7/B8 workers with n8n, rewrite B2–B9 auth/route handlers.
- **Effort & Reuse:** Discards substantial tested B2/B7/B8/B9 infrastructure; high regression risk; exceeds ₹20k–₹25k budget and delays V1 delivery.
- **Worker/Hosting:** Netlify serverless functions cannot host long-running B7/B8 workers; n8n requires separate self-hosted or paid cloud instance.

## Recommendation (Requires Client Confirmation)
Recommend **Option A** (or **Option B** using Supabase PostgreSQL as the managed Postgres host) so the ₹20k–₹25k budget goes directly into V1 Brand Passport, Credential Vault, Digital Trust Page, AI Brand Twin, Compliance Preflight, Appointments, and Attribution rather than rewriting working auth and workflow engines.

## Row Level Security (RLS) Implementation Design (Planned for R9)
- Create a dedicated non-superuser, non-`BYPASSRLS` application DB role (`artha_app`) for runtime queries; keep `artha_migrator` for `pnpm db:migrate`.
- Wrap tenant-scoped transactions with `SELECT set_config('app.current_org_id', $1, true)` (transaction-local `SET LOCAL` so PgBouncer transaction pooling never leaks tenant context across requests).
- Policies: fail-closed `USING (organization_id = current_setting('app.current_org_id', true)::uuid)`.
- Public Trust Pages & workers use explicit scoped policies or controlled `SECURITY DEFINER` views/functions rather than disabling RLS globally.

