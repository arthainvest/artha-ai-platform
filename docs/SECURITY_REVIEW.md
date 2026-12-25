# Security Review & Findings Register (Phase B9)

| ID | Severity | Affected Files | Evidence & Impact | Remediation & Status |
|---|---|---|---|---|
| **SEC-01** | High | `src/app/api/webhooks/clerk/route.ts` | Verified Svix signature but had no durable `svix-id` deduplication; replayed webhooks could re-run identity sync/deactivation. | **Fixed:** Added `processed_webhook_events` table (`0006`) and atomic `onConflictDoNothing` deduplication on `(provider, event_id)`. |
| **SEC-02** | High | `src/lib/rate-limit.ts` | No durable rate limiting across API routes or public endpoints. | **Fixed:** Added PostgreSQL-backed atomic `rate_limits` bucket limiter with category policies (`ai_process`, `widget_public`, etc.) and fail-closed sensitive enforcement. |
| **SEC-03** | High | `src/lib/pagination.ts` | `parseJsonBody` called `request.json()` without a bounded byte limit. | **Fixed:** Enforced `DEFAULT_MAX_JSON_BODY_BYTES` (1 MB) and `PayloadTooLargeError` (413). |
| **SEC-04** | High | `src/modules/widget/*` | No public website chat session boundary existed. | **Fixed:** Added `widget_configs` (disabled by default) and `widget_sessions` with SHA-256 hashed 32-byte tokens, TTL, revocation, and origin checks. |
| **SEC-05** | Medium | `src/modules/ai/ai.orchestrator.ts` | Pre-call `findMessageByExternalId` check allowed concurrent duplicate requests to invoke Anthropic twice. | **Fixed:** Added `ai_execution_runs` lease reservation (`acquireAiExecutionLease`) and per-org concurrency cap (`AI_MAX_CONCURRENT_RUNS_PER_ORG`). |
| **SEC-06** | Medium | `src/modules/authorization/roles.ts` | `viewer` lacked `notifications:manage_own`, blocking self-inbox read/archive/preferences. | **Fixed:** Granted `notifications:manage_own` to `viewer` while keeping all business mutation permissions denied. |
| **SEC-07** | Medium | `next.config.ts` | Missing HTTP security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Cache-Control: no-store` on `/api/*`, HSTS). | **Fixed:** Configured security headers in `next.config.ts`. |
| **SEC-08** | Medium | `src/modules/knowledge/storage/` | Only dev-only `LocalDocumentStorage` existed; no private object storage boundary or malware scanning. | **Partially Resolved:** Added `S3CompatibleDocumentStorage` interface & config validation; live SigV4 upload and malware scanning remain deployment dependencies. |
| **SEC-09** | Low | `pnpm audit --prod` | Network timeout in offline WSL prevented dependency vulnerability scan. | **Pending:** Run `pnpm audit --prod` in CI or online environment. |

