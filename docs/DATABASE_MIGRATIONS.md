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

### Neon PostgreSQL Placeholder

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

