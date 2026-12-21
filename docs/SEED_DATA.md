# Seed Data Guide

## Synthetic Data Policy

The development seed script (`src/db/seed.ts`) contains **100% synthetic data** only:

- No real customer names, emails, or phone numbers (`.example` / `.invalid` domains and `+91000000000x` placeholders).
- No PAN, Aadhaar, or bank account details.
- No invented financial products, returns, interest rates, or fake approved financial documents.
- No AI provider API keys.

## Running the Seed Script

1. Ensure `DATABASE_URL` is configured in `.env.local` pointing to a **non-production** database and migrations have been applied (`pnpm db:migrate`).
2. Run with an explicit development environment:

```bash
NODE_ENV=development pnpm db:seed
```

## Environment Restrictions & Idempotency

- `src/db/seed.ts` refuses to run unless `NODE_ENV` is explicitly `development` or `test`.
- Running in `production` or with an unset `NODE_ENV` throws an error immediately.
- All inserts use deterministic UUIDs and `onConflictDoNothing()`, so running the seed script multiple times will not create duplicate records.

