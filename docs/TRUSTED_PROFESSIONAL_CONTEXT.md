# Trusted Professional Context & Readiness (Phase R2)

- **`getTrustedProfessionalContext(organizationId, professionalId)` (`src/modules/trust/trusted-context.service.ts`):**
  Assembles approved Brand Passport, eligible non-expired/non-revoked credentials, applicable disclosures, active approved facts, public-eligible assets, and publicly enabled testimonials with SHA-256 `contextFingerprint` and full version provenance.
- **`toPublicTrustProjection(ctx)`:** Filters strictly to `publicVisibility === true` items and excludes all private evidence and storage keys.
- **`getProfessionalTrustReadiness`:** Computes derived readiness flags (`brandPassportApproved`, `credentialSubmitted`, `eligibleCredentialsAvailable`, `requiredDisclosuresAvailable`, `publicIdentityReady`, `contentGenerationReady`, `complianceCertified: false`).

