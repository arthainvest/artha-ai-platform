# Consent Management & Communication Policy (Phase B8)

## Consent Model
`consent_records` preserves immutable append-only history per `(organization_id, contact_id, consent_type, channel, purpose)` with `consent_source`, `consent_text_version`, `recorded_by_user_id`, and UTC timestamps.

## Deterministic Precedence
`evaluateEffectiveConsent` orders matching records by effective event timestamp (`withdrawn_at` / `granted_at` / `created_at`) descending, with withdrawals breaking ties over grants. A stale grant cannot override a newer withdrawal.

## Communication Policy
`evaluateCommunicationPolicy` is evaluated both when scheduling and **immediately before** external submission. If consent is withdrawn while a job is queued, the job is marked `suppressed` (`consent_withdrawn`).
Note: An unavoidable race window exists between the final pre-send consent check and an external provider accepting the HTTP request.
Consent records alone do not constitute legal DPDP, TRAI, SEBI, or IRDAI compliance.

