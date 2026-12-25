# Production Deployment Architecture (Phase B9)

## Components
1. **Next.js Web App:** `pnpm start` (deployable on Vercel or Node 24 container via `Dockerfile`).
2. **PostgreSQL / Neon:** Primary DB with `pgvector` extension enabled. Use direct/unpooled URL for `pnpm db:migrate` and pooled URL for runtime.
3. **Automation Worker:** `pnpm automation:worker` (long-running Node 24 process, e.g. Railway/Fly/ECS).
4. **Notification Worker:** `pnpm notifications:worker` (long-running Node 24 process).

## Deployment Sequence
1. Run `pnpm config:check` in production environment.
2. Pause workers if applying incompatible schema changes.
3. Run `pnpm db:migrate` against production DB (after backup).
4. Deploy web app (`pnpm start`), then start `automation:worker` and `notifications:worker`.
5. Verify `GET /api/health` and `GET /api/health/ready`.

