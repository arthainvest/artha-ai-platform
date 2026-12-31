# External Service Setup Guide (Phase B9)

1. **Neon PostgreSQL (Production & Test):** Create separate projects/branches (`DATABASE_URL`, `TEST_DATABASE_URL`) with `pgvector` enabled.
2. **Migrations:** Run `pnpm db:migrate` using a direct (non-pooled) PostgreSQL URL.
3. **Clerk:** Configure `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and webhook endpoint `/api/webhooks/clerk` (`CLERK_WEBHOOK_SECRET`).
4. **Anthropic & OpenAI:** Provision `ANTHROPIC_API_KEY` (separate from Claude consumer subscriptions) and `OPENAI_API_KEY`.
5. **Private Object Storage:** Set `DOCUMENT_STORAGE_PROVIDER=s3` and `OBJECT_STORAGE_*` credentials for a private S3-compatible bucket.
6. **Resend Email:** Verify sending domain, set `EMAIL_PROVIDER=resend`, `EMAIL_DELIVERY_ENABLED=true`, `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`.
7. **Workers & Verification:** Run `pnpm config:check`, start `pnpm automation:worker` and `pnpm notifications:worker`, and verify `GET /api/health/ready`.
8. **WhatsApp (Deferred):** Requires Meta Business verification and approved templates before enabling `WHATSAPP_ENABLED=true`.


## R10 Additions (PostgreSQL Extensions, Restricted Role & Platform Bootstrap)
9. **Required PostgreSQL Extensions:** Ensure both `vector` (migration `0003`) and `btree_gist` (migration `0012` exclusion constraint `excl_appointments_no_overlap`) are enabled.
10. **Restricted Runtime Role:** Provision non-superuser `artha_app` without `BYPASSRLS` for application runtime queries (`withTenantContext`) and keep `artha_migrator` for `pnpm db:migrate`.
11. **Platform Admin Bootstrap:** After creating the operator's internal `users` row via Clerk sign-in, run `BOOTSTRAP_PLATFORM_ADMIN_USER_ID=<uuid> BOOTSTRAP_PLATFORM_ADMIN_REASON="Initial operator" pnpm platform:bootstrap`.
