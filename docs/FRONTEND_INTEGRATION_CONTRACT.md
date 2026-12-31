# Frontend Integration Contract (Phase R10)

## 1. Authentication & Capability Discovery
- **Provider**: Clerk handles browser sign-in/sign-up; backend verifies session server-side and maps to internal `users.id`.
- **Bootstrap Endpoint**: `GET /api/auth/me` returns:
  - `user`: `{ id, email, fullName, status, createdAt, updatedAt }`
  - `memberships`: `[{ organizationId, organizationName, organizationSlug, organizationStatus, role, membershipStatus }]`
  - `platformRole`: `"platform_admin" | "platform_reviewer" | null`
- **Important**: Frontend visibility checks are UX-only; every protected API enforces server-side RBAC, organization membership, professional ownership, and PostgreSQL RLS.

## 2. API Conventions & Error Handling
- **Base Paths**:
  - Public: `/api/public/...`, `/api/widget/...`, `/api/verticals`
  - Organization/Professional: `/api/organizations/[organizationId]/...`
  - Platform Admin: `/api/platform/...`
- **Standard Error Envelope**:
  ```json
  {
    "error": {
      "code": "UNAUTHENTICATED | FORBIDDEN | NOT_FOUND | VALIDATION_ERROR | CONFLICT | UNPROCESSABLE_ENTITY | PAYLOAD_TOO_LARGE | RATE_LIMIT_EXCEEDED",
      "message": "Human-safe error message"
    }
  }
  ```
- **HTTP Statuses**: `401` (unauthenticated), `403` (missing permission / disabled entitlement / self-approval), `404` (missing or cross-tenant concealed), `409` (`expectedRevision` conflict / overlapping slot / duplicate), `422` (domain readiness/safety/RED block), `429` (rate limit with `Retry-After`).

## 3. Core Domain Workflows
- **Optimistic Concurrency**: Brand Passport draft (`brand-passport/draft`), Trust Page draft (`trust-page/draft`), and Content Studio draft (`contents/[contentId]`) require `expectedRevision`. On `409`, re-fetch and merge.
- **Idempotency**: Supported via `idempotencyKey` on AI generation, compliance preflight, public enquiries, public bookings, and public analytics events.
- **Content & Compliance Lifecycle**: `draft` → `ready_for_compliance_review` → `runCompliancePreflight` (`green` | `amber` | `red`) → `submitContentForReview` → `acknowledgeAmberFinding` (if AMBER) → separate reviewer `decideContentReview` → `authorizeContentPublication` → Trust Page `approvedContentVersionIds` or `exportMode=authorized_publication`.
- **Appointments & Timezones**: Slot retrieval (`GET .../availability`) does **not** reserve a slot. `POST .../appointments` enforces `pg_advisory_xact_lock` + GiST exclusion and returns a one-time `managementToken` for `/api/public/appointments/manage/[token]` (`Cache-Control: no-store`).
- **Analytics Freshness**: `GET .../analytics` returns `dataFreshnessAt`, `unavailableMetrics`, `measurementLimitations`, and `null` for zero-denominator rates.

## 4. Developing Frontend Without External Credentials
Use synthetic fixtures in `src/db/fixtures/r10-synthetic-fixtures.ts` to exercise loading, empty, GREEN/AMBER/RED, and disabled-feature states locally. Never bypass production auth or fall back silently to mock data in production builds.

