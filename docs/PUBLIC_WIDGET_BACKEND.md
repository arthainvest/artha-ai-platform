# Public Website Chat Widget Backend (Phase B9)

- **Configuration (`widget_configs`):** Disabled by default (`enabled = false`). Admins manage `enabled`, `allowedOrigins`, and `welcomeMessage` via `GET / PATCH /api/organizations/[organizationId]/widget`.
- **Sessions (`widget_sessions`):** `POST /api/widget/[publicId]/sessions` creates a prospect contact, `website` conversation, and a 32-byte random bearer token (`wgs_...`) stored as a SHA-256 `token_hash` with TTL (`WIDGET_SESSION_TTL_MINUTES`, default 120m).
- **Messaging:** `GET / POST /api/widget/[publicId]/messages` requires `Authorization: Bearer wgs_...`, validates session expiry/revocation and origin allowlist, and exposes only `contact`, `ai_agent`, and `user` messages (never internal `system` metadata or CRM records).

