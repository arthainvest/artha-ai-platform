# Brand Passport & Versioning (Phase R1)

- **Tables:** `brand_passports` (one active passport per professional) and `brand_passport_versions` (`versionNumber` unique per passport, `revision` for optimistic concurrency, deterministic SHA-256 `contentHash`).
- **Lifecycle:** `draft -> submitted -> approved | rejected`, `approved -> superseded`.
- **Immutability:** `submitted`, `approved`, `rejected`, and `superseded` versions are immutable. Editing an approved Brand Passport requires `POST .../brand-passport/draft` to clone a new `draft` version without overwriting the live `approvedVersionId`.
- **Approved Context Contract:** `getApprovedBrandContext(organizationId, professionalId)` returns only the approved version with provenance and refuses to fall back to unapproved drafts.

