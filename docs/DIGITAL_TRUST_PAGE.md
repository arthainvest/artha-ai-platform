# Digital Trust Page & Public Identity (Phase R3)

## Overview
Phase R3 implements the multi-tenant Digital Trust Page, immutable published snapshots, slug lifecycle with redirect history, QR / public identity resolution, RFC 6350 vCard export, and click-to-chat WhatsApp CTA generation.

## Data Model (`src/db/schema/trust-pages.ts`)
- `trust_pages`: One non-archived page per `(organization_id, professional_id)`, holding `slug`, `public_id`, `status` (`draft`, `published`, `unpublished`, `archived`), `current_draft_config`, `draft_revision`, `published_version_id`, and `widget_config_id`.
- `trust_page_versions`: Immutable published snapshots (`version_number`, `snapshot`, `content_hash`, `provenance`).
- `trust_page_slug_history`: Tracks retired slugs for permanent lookup/redirect resolution to the active slug.
- **RLS**: Fail-closed tenant isolation (`rls_trust_pages_tenant_isolation`, `rls_trust_page_versions_tenant_isolation`, `rls_trust_page_slug_history_tenant_isolation`).

## Services (`src/modules/trust-pages/`)
- `trust-page.schemas.ts`: Slug normalization and reserved word blocking (`admin`, `api`, `app`, `public`, etc.), theme/section/CTA registries, HTML/script injection blocking, R6 section blocking (`appointment_cta`), and `buildWhatsAppClickToChatUrl`.
- `trust-page.service.ts`: Draft CRUD with optimistic `expectedRevision`, `changeTrustPageSlug` with slug history, `getTrustPagePublicationReadiness`, `buildTrustPageSnapshot` (from R1 Brand Passport + R2 `getTrustedProfessionalContext`), `publishTrustPage`, `unpublishTrustPage`, `archiveTrustPage`, and `validatePublishedTrustDependencies`.
- `public-profile.service.ts`: `getPublicTrustPageBySlug`, `resolvePublicIdentity`, `buildDigitalBusinessCard`, `buildVCardDocument` (RFC 6350 escaping), and `getPublicBrandAssetBytes`.

## API Routes
- Protected (`authorizeOrganizationRequest` + `trust_pages:*`):
  - `GET / POST /api/organizations/[organizationId]/professionals/[professionalId]/trust-page`
  - `PATCH /api/organizations/[organizationId]/professionals/[professionalId]/trust-page/draft`
  - `PATCH /api/organizations/[organizationId]/professionals/[professionalId]/trust-page/slug`
  - `GET /api/organizations/[organizationId]/professionals/[professionalId]/trust-page/readiness`
  - `GET /api/organizations/[organizationId]/professionals/[professionalId]/trust-page/preview`
  - `GET /api/organizations/[organizationId]/professionals/[professionalId]/trust-page/versions`
  - `POST /api/organizations/[organizationId]/professionals/[professionalId]/trust-page/[action]` (`publish`, `unpublish`, `archive`)
- Public (published snapshot only, rate-limited):
  - `GET /api/public/trust-pages/[slug]`
  - `GET /api/public/trust-pages/[slug]/assets/[assetId]`
  - `GET /api/public/identity/[publicId]`
  - `GET /api/public/identity/[publicId]/card` (`?format=json|vcard`)
  - `GET /api/public/identity/[publicId]/qr` (`pngSupported: false`, stable URL contract)

