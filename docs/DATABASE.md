# Database Foundation

## Stack

- **PostgreSQL** (compatible with local PostgreSQL and serverless **Neon PostgreSQL**)
- **Drizzle ORM** (`drizzle-orm/postgres-js`)
- **Driver:** `postgres` (postgres.js)
- **Migrations:** `drizzle-kit`

## Configuration

- `drizzle.config.ts` points to `./src/db/schema/index.ts` and outputs migrations to `./drizzle`.
- `src/config/env.ts` validates `DATABASE_URL` with Zod (`postgres://` or `postgresql://`) when `getDatabaseUrl()` is called, allowing builds and non-database health checks to run without a live database.
- `src/db/index.ts` lazily initializes a pooled `postgres` client (`prepare: false` for PgBouncer / Neon transaction pooler compatibility, and `ssl: "require"` when `neon.tech` or `sslmode=require` is detected).

## Usage

1. Set `DATABASE_URL` in `.env.local` (see `.env.example`).
2. Add table definitions under `src/db/schema/` and export them from `src/db/schema/index.ts`.
3. Generate and apply migrations:
   ```bash
   pnpm db:generate
   pnpm db:migrate
   ```

