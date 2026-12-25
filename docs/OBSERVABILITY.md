# Observability, Logging & Health Probes (Phase B9)

- **Structured Logging (`src/lib/logger.ts`):** Emits JSON logs filtered by `LOG_LEVEL` (`debug`, `info`, `warn`, `error`) and sanitized via `sanitizeAuditMetadata` to strip credentials, tokens, OTPs, PAN/Aadhaar, and cookies.
- **Liveness (`GET /api/health`):** Confirms the Next.js process is responsive without touching external dependencies.
- **Readiness (`GET /api/health/ready`):** Executes a bounded 3-second `SELECT 1` database check and reports non-sensitive status (`ok` / `unavailable`, `configured` / `unconfigured` / `disabled` / `deferred`) without exposing hostnames or credentials.

