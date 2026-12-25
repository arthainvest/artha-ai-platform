# Notification & Reminder Worker (Phase B8)

## Commands
- `pnpm notifications:run-once`: Runs a single bounded cycle (reminders + deliveries) and exits.
- `pnpm notifications:worker`: Runs the polling worker loop with `SIGINT`/`SIGTERM` graceful shutdown.

## Concurrency & Lease Fencing
- Claiming uses PostgreSQL `FOR UPDATE SKIP LOCKED` with unique `lease_token` and `lease_expires_at`.
- Expired `processing` leases are recovered automatically on subsequent worker cycles.
- All terminal and retry updates are fenced by `WHERE id = ... AND lease_token = ... AND status = 'processing'`.
- Production deployments require an external worker process; Next.js request handlers do not host background loops.

