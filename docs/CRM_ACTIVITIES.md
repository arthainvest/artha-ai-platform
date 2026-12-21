# Artha AI — Lead Activities & Audit Logs

## Activity Types (`src/modules/activities/`)

`lead_activities` preserves an immutable, chronological timeline per lead:

- `lead_created`
- `lead_updated`
- `status_changed`
- `assigned`
- `reassigned`
- `note_added` (manual note via `POST /leads/[leadId]/activities`)
- `follow_up_scheduled`
- `lead_converted`
- `lead_lost`
- `lead_reopened`

- `actorUserId` is always derived from the authenticated session (`context.user.id`), never from request bodies.
- Activities are paginated (`page`, `limit`, max `100`) and sorted deterministically (`created_at DESC, id DESC`).
- No update or delete endpoints exist for historical activities.

## Audit Logs (`src/modules/audit/audit.service.ts`)

`audit_logs` is separate from the user-facing activity timeline and records security-relevant mutations atomically inside the same `db.transaction()` as the CRM mutation:

- `contact_created`, `contact_updated`, `contact_archived`
- `lead_created`, `lead_updated`, `lead_status_changed`, `lead_assigned`, `lead_archived`
- `activity_note_added`

`sanitizeAuditMetadata()` strips sensitive keys (`password`, `secret`, `token`, `apiKey`, `otp`, `pan`, `aadhaar`, `bank`, etc.) before persistence.

