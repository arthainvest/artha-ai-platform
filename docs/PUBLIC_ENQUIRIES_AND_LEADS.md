# Public Enquiries, Consent & Lead Management (Phase R6)

## Public Enquiry Pipeline (`src/modules/enquiries/`)
- `POST /api/public/trust-pages/[slug]/enquiries` resolves the active published Trust Page (`trust_pages`), enforces rate limiting and honeypot checks, and never trusts client-supplied `organizationId` or `professionalId`.
- **Contact Deduplication (`contact-dedup.ts`)**: Normalizes email/phone within the tenant; reuses matching contacts, flags conflicting email/phone matches as `ambiguous_review` without merging, and never leaks whether a contact already existed in CRM.
- **Consent (`consent_records`)**: Always records `service_delivery` consent tied to `privacyNoticeVersion`; `marketing` consent is recorded only when `marketingConsentGranted === true` (never preselected or inferred).
- **CRM Integration**: Associates or creates a professional-scoped `leads` record (`professional_id`, `enquiry_category`), inserts `lead_activities`, notifies the professional via `createInternalNotification`, and emits `enquiry.received` / `lead.created`.

