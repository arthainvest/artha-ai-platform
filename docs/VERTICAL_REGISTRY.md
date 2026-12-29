# Vertical Registry (Phase R1)

Implemented in `src/modules/verticals/vertical.registry.ts`:
- **Enabled in V1:** `mfd` (`src/modules/verticals/definitions/mfd.ts`) — defines MFD profile fields, required onboarding fields, supported credential categories (`amfi_arn`, `euin`, `nism_va`), content categories, and disclosure configuration references.
- **Disabled in V1:** `insurance`, `wealth`, `financial_planning`, `ca`, `loan_dsa`. Attempting to create a professional with a disabled vertical throws `UnprocessableEntityError` (422).

