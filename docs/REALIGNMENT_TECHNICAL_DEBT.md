# Realignment Technical Debt & Risk Register (Phase R0)

| Debt ID | Severity | Area | Evidence & Impact | Planned Remediation | Phase |
|---|---|---|---|---|---|
| TD-01 | High | PostgreSQL Integration Tests | `tests/db-integration.test.ts` (6 tests) skipped; live DB constraints & `SKIP LOCKED` concurrency unverified. | Run against `compose.test.yml` / CI `pgvector:pg16`. | R9 |
| TD-02 | High | PostgreSQL Row Level Security | Tenant isolation is app-level + composite FKs; no DB RLS policies exist yet. | Implement `artha_app` non-bypass role + `SET LOCAL` RLS policies. | R9 |
| TD-03 | High | S3 Object Storage Adapter | `S3CompatibleDocumentStorage` (`s3-document-storage.ts`) is an interface/config boundary without live SigV4 client; `LocalDocumentStorage` is dev-only. | Implement AWS SDK S3 SigV4 adapter + private signed URLs + malware scan hook. | R2/R9 |
| TD-04 | Medium | Custom PDF Parser | `PdfDocumentParser` linearizes complex tables and lacks OCR/CMap/CID support. | Replace with maintained server-compatible PDF parser + resource bounds. | R9 |
| TD-05 | Medium | Rate-Limit Route Coverage | `enforceRateLimit` is implemented in `rate-limit.ts` and wired to widget routes, but not yet wired across all authenticated AI/upload/mutation routes. | Wire `enforceRateLimit` into `authorizeOrganizationRequest` / high-cost routes. | R9 |
| TD-06 | Medium | Dependency Audit (`pnpm audit`) | Offline WSL blocks `registry.npmjs.org` audit. | Execute in CI / online environment. | R9/R10 |
| TD-07 | Medium | Offline Google Fonts Build | `src/app/layout.tsx` previously fetched `Geist` from `fonts.googleapis.com`. | **Fixed in R1:** Replaced with system font CSS variables in `src/app/globals.css`. | Resolved (R1) |
| TD-08 | Low | Financial Products Table | `financial_products` & `product_categories` unused in Brand Passport V1. | Deactivate in V1 UI; retain schema until deprecation confirmed. | R10 |

