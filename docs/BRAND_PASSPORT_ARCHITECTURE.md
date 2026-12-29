# Brand Passport Architecture (Phase R0)

## Role in Platform
`BrandPassport` is the single authoritative structured identity for a financial professional or firm. Public Trust Pages, AI Brand Twin prompts, and Compliance Preflight checks all read from the **latest approved Brand Passport version** (`brand_passport_versions`).

## Core Fields
- **Identity & Vertical:** `professionalName`, `businessName`, `professionTitle`, `verticalKey` (`mfd` in V1), `bio`, `location`, `yearsOfExperience`, `targetCustomers`, `services`.
- **Visual & Communication:** `profilePhotoAssetId`, `logoAssetId`, `brandColors`, `typographyPreference`, `preferredLanguages`, `communicationTone`, `approvedCtas`.
- **Linked Authoritative Records (Not Duplicated):**
  - `credentials` (ARN, EUIN, registrations — managed in Credential Vault)
  - `disclosures` (versioned regulatory/risk disclosures)
  - `approved_brand_facts` (approved claims, awards, milestones)

## Draft vs Approved Lifecycle & Propagation
1. Professionals edit a `draft` version; edits never mutate historical approved snapshots.
2. Sensitive changes (e.g., phone number, ARN/EUIN, business name, disclosures) require review/approval before becoming the active `approved_version_id`.
3. Publishing a new approved Brand Passport version emits `brand_passport.approved`:
   - Triggers Trust Page snapshot rebuild/republication eligibility.
   - Future AI Brand Twin generations bind to the new `brand_passport_version_id`.
   - Disclosure changes flag existing published content/Trust Pages for review without silently overwriting historical content.
4. **Public/Private Classification:** Public snapshots expose only allowlisted display fields; private contact notes, internal review comments, and credential evidence files are strictly excluded.

