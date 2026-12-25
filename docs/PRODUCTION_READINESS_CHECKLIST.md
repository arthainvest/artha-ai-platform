# Production Readiness Checklist (Phase B9)

- [x] `pnpm lint`, `pnpm typecheck`, `pnpm db:check`, `pnpm build`, and unit/API tests passing locally.
- [x] Durable rate limiting, bounded JSON parsing, security headers, and webhook deduplication implemented.
- [x] Public widget session boundary and admin org/member/AI agent APIs implemented.
- [ ] Live PostgreSQL (`pgvector`) migrations and `tests/db-integration.test.ts` executed.
- [ ] Live Clerk, Anthropic, OpenAI, Resend, and S3 object-storage integration smoke tests executed.
- [ ] `pnpm audit --prod` executed in an online environment / CI.
- [ ] Legal/regulatory review (DPDP, SEBI, IRDAI, TRAI) completed before real customer onboarding.

