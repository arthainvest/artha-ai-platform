# Security Audit, Threat Model & Hardening Register (Phase R9)

## 1. Threat Model & Trust Boundaries
- **Public Boundary (`/api/public/*`, `/api/widget/*`)**: Untrusted internet callers. Tenant and professional context must be derived strictly from validated published resources (`trust_pages.slug`, `publicId`, `campaign_links.shortCode`, `appointment_management_tokens.tokenHash`), never from client-supplied `organizationId` or `professionalId`.
- **Tenant Boundary (`/api/organizations/[organizationId]/*`)**: Clerk-verified session mapped to internal `users.id`, checked against active `organization_memberships`, RBAC `ROLE_PERMISSIONS`, professional ownership (`assertCanManageProfessional`), and transaction-local PostgreSQL RLS (`withTenantContext`).
- **Platform Boundary (`/api/platform/*`)**: Strictly isolated via `platform_memberships` (`platform_admin`, `platform_reviewer`), `withPlatformScope` (`app.is_platform_actor = 'true'`), and `platform_review_assignments`. Organization owners cannot access platform routes.

## 2. Prioritized Findings Register (R9 Audit)

| Finding ID | Severity | Area | Description & Remediation | Status |
| :--- | :--- | :--- | :--- | :--- |
| **R9-F01** | High | Attribution Wiring | `recordConversionAttributionTx` was implemented but not invoked by `submitPublicEnquiry` and `bookPublicAppointment`. Wired transactionally into both pipelines (`enquiry`, `lead`, `appointment`). | **Resolved & Verified (unit/typecheck)** |
| **R9-F02** | High | Feature Entitlements | `assertFeatureEntitled` was only enforced in `automation-templates.service.ts`. Wired into `generateContentWithBrandTwin`, `publishTrustPage`, `submitPublicEnquiry`, `bookPublicAppointment`, `getProfessionalGrowthDashboard`, and `generateMonthlyGrowthReport`. | **Resolved & Verified (unit/typecheck)** |
| **R9-F03** | High | Public Content Invalidation | `getPublicTrustPageBySlug` revalidated credentials, disclosures, and assets at read time, but not `approvedContentVersionIds`. Added read-time `assertContentPublicationEligible` check. | **Resolved & Verified (unit/typecheck)** |
| **R9-F04** | High | Platform Admin Bootstrap | Added operator-controlled CLI `src/modules/platform-admin/bootstrap.cli.ts` (`pnpm platform:bootstrap`) refusing default passwords, email auto-privilege, or duplicate admin bootstrap. | **Resolved & Verified (unit)** |
| **R9-F05** | Medium | Auth Discovery Contract | Enriched `GET /api/auth/me` to return `{ user, memberships, platformRole }` for safe frontend capability discovery. | **Resolved & Verified (build/test)** |
| **TD-01 / TD-02** | High | Live PostgreSQL & RLS | 77 tables have schemas, composite FKs, and RLS policies; live execution of `tests/db-integration.test.ts` (11 tests) awaits `TEST_DATABASE_URL`. | **Pending External DB** |
| **TD-03** | High | Private S3 Storage | AWS SigV4 implementation complete (`s3-document-storage.ts`); live bucket smoke test & AV scanning pending deployment. | **Pending External S3** |
| **TD-04** | Medium | PDF Parser | Custom `PdfDocumentParser` lacks OCR/CMap/CID support; unsupported PDFs fail explicitly rather than indexing corrupted text. | **Documented Limitation** |
| **TD-06** | Medium | Dependency Audit | `pnpm audit` requires outbound network to `registry.npmjs.org` (offline WSL). | **Pending Online CI** |
| **TD-09** | Low | QR PNG Generation | `GET /api/public/identity/[publicId]/qr` returns `pngSupported: false` with stable identity URL contract (`qrcode` package not installed offline). | **Pending Offline Dependency** |

## 3. Database Role Provisioning (Production Reference)
In production, create a restricted non-superuser application role (`artha_app`) without `BYPASSRLS`, while keeping `artha_migrator` as migration owner. Every tenant query executes inside `withTenantContext` (`SET LOCAL app.current_org_id = ...`).

