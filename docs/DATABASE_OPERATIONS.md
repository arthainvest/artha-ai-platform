# Database Operations (Phase B9)

- **Migrations:** `0000` through `0006` (`drizzle/0006_perfect_prima.sql`) are versioned and validated via `pnpm db:check`. Never use `drizzle-kit push` in production.
- **Neon Pooled vs Direct:** Run `pnpm db:migrate` using a direct (non-PgBouncer) PostgreSQL connection string; runtime queries use `DATABASE_URL` with a singleton `postgres` pool (`src/db/index.ts`).
- **Backups & Recovery:** Enable Neon Point-in-Time Recovery (PITR) and take a snapshot before every migration. Object storage (`S3`) versioning/backups are managed separately from PostgreSQL.
- **Query Performance:** Core list endpoints use bounded `LIMIT`/`OFFSET`, deterministic ordering, and organization-scoped composite indexes. Run `EXPLAIN ANALYZE` against a populated `TEST_DATABASE_URL` before scaling.

