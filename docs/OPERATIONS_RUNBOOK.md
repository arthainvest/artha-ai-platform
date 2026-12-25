# Operations Runbook (Phase B9)

- **Database Connection Failure:** Check `GET /api/health/ready`, verify `DATABASE_URL` / Neon pooler status, and inspect connection limits.
- **Clerk Auth Failure:** Verify `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `CLERK_WEBHOOK_SECRET` via `pnpm config:check`.
- **Anthropic / OpenAI Failure:** Inspect `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` billing/rate limits; failed AI runs release `ai_execution_runs` leases cleanly.
- **Worker Stopped / Expired Leases:** Restart `pnpm automation:worker` or `pnpm notifications:worker`; expired leases are reclaimed automatically on the next cycle.
- **Ambiguous Email Delivery (`delivery_unknown`):** Inspect `notification_deliveries` and Resend dashboard using the job's `idempotency_key` before manual retry.
- **Suspected Credential or Cross-Tenant Exposure:** Rotate affected API keys/secrets immediately, review `audit_logs` (`GET .../audit-logs`), and suspend impacted memberships if needed.

