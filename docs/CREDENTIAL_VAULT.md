# Credential Vault & Verification Lifecycle (Phase R2)

- **Tables:** `credentials`, `credential_versions`, `credential_evidence` (`src/db/schema/trust.ts`).
- **Identifiers:** Stored verbatim as strings (`credentialIdentifier`) without stripping leading zeros.
- **Lifecycle & Provenance:** `self_reported` -> `submitted` -> `internally_approved` (or `rejected` / `expired` / `revoked` / `archived`). Internal approval never sets `independently_verified`.
- **Non-Self-Verification:** Holders and submitters (`submittedBy === ctx.user.id` or `prof.userId === ctx.user.id`) are strictly blocked from approving their own credentials (`ForbiddenError`).
- **Effective Validity:** `isCredentialCurrentlyEligible` checks active status, non-revoked, non-archived, and `expiresAt > now`.

