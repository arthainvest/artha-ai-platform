# Brand Asset Management (Phase R2)

- **Table:** `brand_assets` (`business_logo`, `profile_photo`, `brand_illustration`, `banner_image`, `brand_guideline_pdf`, `content_reference`).
- **Validation (`src/lib/file-validation.ts`):** Magic-byte signature verification (PDF, PNG, JPEG, WebP), SVG/executable rejection, image dimension parsing & 25 MP pixel limit, SHA-256 hashing.
- **Public Eligibility:** Assets default to `publicEligible = false` until approved (`brand_assets:review`). Private `storageKey` is never returned in `SafeBrandAssetDto` or public projections.

