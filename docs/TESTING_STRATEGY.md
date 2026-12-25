# Testing Strategy (Phase B9)

- **Unit & API Security Tests (`pnpm test`):** Vitest tests covering RBAC, Clerk identity sync, CRM, Conversations, AI safety/orchestration, Knowledge parsing/RAG, Automations, Tasks/Reminders, Notifications/Consent, Rate Limiting, Widget sessions, Readiness, and Audit APIs.
- **PostgreSQL Integration Tests (`tests/db-integration.test.ts`):** Requires `TEST_DATABASE_URL` (disposable `pgvector`-enabled PostgreSQL via `compose.test.yml` or CI service). Explicitly skipped when `TEST_DATABASE_URL` is unset and never reported as passed.
- **CI (`.github/workflows/ci.yml`):** Runs `lint`, `typecheck`, `db:check`, `test`, `build`, and isolated `postgres-integration`.

