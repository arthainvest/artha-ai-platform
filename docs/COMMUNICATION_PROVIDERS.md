# Communication Providers & WhatsApp Foundation (Phase B8)

## Email Provider Abstraction
- `EMAIL_PROVIDER=disabled` and `EMAIL_DELIVERY_ENABLED=false` by default.
- `DisabledEmailProvider`: rejects sends safely without network calls.
- `ResendEmailProvider`: uses Resend REST API (`Idempotency-Key` + `AbortSignal.timeout`).
- `MockEmailProvider`: deterministic in-memory provider for unit tests.

## WhatsApp Business Foundation (Deferred)
`src/modules/communications/whatsapp.foundation.ts` defines the typed approved-template contract and `WHATSAPP_*` environment placeholders.
WhatsApp delivery remains **explicitly deferred** and non-operational until:
- Official Meta Business & WhatsApp Business Account verification
- Approved Meta message templates
- Webhook signature verification (`WHATSAPP_APP_SECRET`) and delivery status callbacks
- Explicit customer WhatsApp opt-in and 24h customer-service window enforcement

