# Platform Administration, Reviewer Workflows & Operational Automation (Phase R8)

## Platform Identity & Authorization (`src/modules/platform-admin/platform.auth.ts`)
- **Strict Separation**: Platform roles (`platform_admin`, `platform_reviewer`) live in `platform_memberships` and are completely separate from organization `owner`/`admin` memberships and email domains.
- **Fail-Closed RLS**: `platform_memberships` and `platform_administrative_actions` require `app.is_platform_actor = 'true'` set inside `withPlatformScope`.
- **Role Lifecycle**: `grantPlatformRole` blocks self-modification; `revokePlatformRole` blocks removing the last active `platform_admin`.

## Review Queues, Entitlements & Templates
- **Credential & Content Review**: `platform_reviewer` access requires an active row in `platform_review_assignments`. Credential decisions are strictly `internally_approved` or `rejected` (never `independently_verified`).
- **Feature Entitlements (`entitlements.service.ts`)**: Organization-level overrides in `organization_feature_entitlements` with effective/expiry dates, enforced server-side.
- **Curated Automation Templates (`automation-templates.service.ts`)**: 7 V1 templates instantiate into `automation_rules` in `draft` status (never silently activating marketing comms).
- **Operational Summary & Retries**: `GET /api/platform/operations` reports recorded queue/failure counts and integration configuration states; `POST /api/platform/operations` retries failed automation runs up to `OPERATIONAL_MAX_RETRY_COUNT`.

