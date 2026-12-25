# Implementation Status

## Phase 0 – Backend Phase B6
**Status:** Complete (Local; live DB, pgvector, Clerk, OpenAI, and Anthropic integrations pending external credentials)

## Backend Phase B7: Event-Driven Automation, Workflow Execution & Background Processing
**Status:** Complete (Local implementation, incremental Drizzle migration, lint/typecheck, and unit/API tests verified; live PostgreSQL worker/concurrency tests pending `DATABASE_URL` / `TEST_DATABASE_URL`)

### Completed in Phase B7

- Added `domain_events`, `automation_action_runs`, rule versioning/scheduling columns on `automation_rules`/`automation_runs`, and `follow_up_tasks.idempotency_key` (`drizzle/0004_easy_mikhail_rasputin.sql`).
- Added `automations:execute` RBAC permission (`owner`, `admin`, `manager`) and 12 automation audit actions.
- Implemented typed domain events and transactional outbox (`src/modules/events/`) integrated into B3–B6 domain mutations.
- Implemented declarative condition evaluator (`all`/`any`, exact decimal comparisons, prototype-pollution protection) and 8 whitelisted automation actions (`src/modules/automations/`), including reusable `createFollowUpTaskInternal` (`src/modules/tasks/task.service.ts`) and deferred `notification.requested` event boundary.
- Implemented PostgreSQL worker (`FOR UPDATE SKIP LOCKED`, fenced leases, exponential backoff with jitter, scheduled trigger non-burst catch-up, and loop prevention) + `automation:worker` / `automation:run-once` scripts.
- Implemented all 8 Automation REST API route handlers under `src/app/api/organizations/[organizationId]/automations/**`.
- Added unit/API tests (`tests/automations-rules-conditions.test.ts`, `tests/automations-events-execution.test.ts`, `tests/automations-api.test.ts`) and extended `tests/db-integration.test.ts`.
- Created 6 automation docs (`docs/AUTOMATION_*.md`, `docs/DOMAIN_EVENTS.md`).

### Known Limitations (B6 & B7)

- `next build` requires outbound network access to `fonts.googleapis.com` for `Geist` / `Geist_Mono` in `src/app/layout.tsx` (blocked in offline WSL).
- Custom `PdfDocumentParser` linearizes complex tables and does not support OCR or CMap/CID fonts; `LocalDocumentStorage` is dev-only.
- Live PostgreSQL, `pgvector`, `SKIP LOCKED` worker concurrency, OpenAI, and Anthropic integrations are pending external credentials.
- Notification delivery (`notification.requested`) and full task-management APIs are deferred to B8.
