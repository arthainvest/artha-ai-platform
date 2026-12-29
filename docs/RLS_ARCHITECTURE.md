# Database-Level Row Level Security (Phase R1 Foundation)

- **Mechanism:** `src/db/rls.ts` provides `withTenantContext(db, organizationId, fn)`, which executes `SELECT set_config('app.current_org_id', organizationId, true)` (transaction-local `SET LOCAL`) inside `db.transaction` so PgBouncer/Neon pooled connections never leak tenant context.
- **Policies (`drizzle/0007_good_misty_knight.sql`):** `professionals`, `brand_passports`, and `brand_passport_versions` have `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and fail-closed policies matching `NULLIF(current_setting('app.current_org_id', true), '')::uuid`.
- **Deployment Role Requirement:** Runtime queries must connect as a non-superuser, non-`BYPASSRLS` role (e.g., `artha_app`), while migrations run as `artha_migrator`.
- **Verification Status:** Live restricted-role PostgreSQL RLS enforcement remains **PENDING** until `TEST_DATABASE_URL` is configured.

