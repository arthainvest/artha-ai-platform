# Artha AI — PostgreSQL Worker & Recovery (`src/modules/automations/execution/`)

## Commands

```bash
pnpm automation:run-once   # Single bounded worker cycle
pnpm automation:worker     # Polling loop with SIGINT/SIGTERM graceful shutdown
```

## Claiming, Leases & Retries

- `claimDueDomainEvents()` uses `SELECT ... FOR UPDATE SKIP LOCKED` with `AUTOMATION_WORKER_BATCH_SIZE` (default `10`) and `AUTOMATION_LEASE_DURATION_MS` (default `60000`).
- Completion and retry updates are fenced by `leaseToken` so expired workers cannot overwrite newer state.
- `computeRetryDelayMs()` applies exponential backoff with bounded jitter (`AUTOMATION_RETRY_BASE_MS=5000`, `AUTOMATION_RETRY_MAX_MS=300000`, `AUTOMATION_MAX_ATTEMPTS=3`).
- Scheduled triggers advance `nextRunAt` from `now + interval` on recovery to prevent burst catch-up storms after outages.
- **Deployment Note:** Next.js route handlers do not run background workers; production deployment requires a dedicated worker process or cron runner invoking `runAutomationWorkerOnce()`.

