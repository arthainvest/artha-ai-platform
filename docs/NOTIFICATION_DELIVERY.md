# Notification Delivery & Idempotency (Phase B8)

## Delivery Lifecycle
`notification_deliveries` tracks durable delivery jobs with states:
`pending`, `processing`, `provider_accepted`, `delivered`, `retry_scheduled`, `failed`, `suppressed`, `cancelled`, `delivery_unknown`.

## Provider Acceptance vs Confirmed Delivery
A provider returning `2xx` (`provider_accepted`) only confirms the provider accepted the request; it does **not** mark the job `delivered` without reliable delivery confirmation.

## Idempotency & Ambiguous Outcomes
- Every delivery job has a unique `(organization_id, idempotency_key)` sent to Resend via `Idempotency-Key`.
- Timeouts or unreadable 2xx responses are classified as `ambiguous_outcome` and transitioned to `delivery_unknown` without blind retries.
- Transient/rate-limit errors use bounded exponential backoff with jitter up to `NOTIFICATION_MAX_ATTEMPTS`.
- Consent withdrawal or inactive recipients transition to `suppressed` and are never retried.

