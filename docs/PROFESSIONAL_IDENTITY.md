# Professional Identity Domain (Phase R1)

- **Model:** `professionals` (`src/db/schema/brand-passport.ts`), distinct from `organizations` (tenant) and `users` (authenticated identity).
- **Lifecycle:** `draft -> active | suspended | archived`, `active -> suspended | archived`, `suspended -> active | archived`, `archived -> []`.
- **Ownership:** `userId` is nullable for admin-initiated onboarding, but if provided must belong to an active member of the same organization. Active profiles enforce `(organization_id, user_id)` uniqueness.
- **Public Suspension/Archival:** Suspended or archived professionals cannot initialize/edit/submit Brand Passports or return `getApprovedBrandContext`.

