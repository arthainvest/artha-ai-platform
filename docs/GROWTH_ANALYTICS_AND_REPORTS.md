# Growth Attribution, Analytics & Monthly Reports (Phase R7)

## Architecture
- **Schema (`src/db/schema/analytics.ts`)**: `campaigns`, `campaign_links`, `analytics_sessions`, `analytics_events`, `attribution_touches`, `analytics_daily_rollups`, `monthly_growth_reports`, `analytics_processing_checkpoints` — all protected by fail-closed RLS (`drizzle/0013_sloppy_terror.sql`).
- **Event Taxonomy & Public Ingestion**: `POST /api/public/trust-pages/[slug]/events` allowlists 10 public interaction events only (`trust_page.viewed`, `cta.clicked`, `whatsapp_cta.clicked`, etc.) and rejects business outcome fabrication (`lead.converted`, `appointment.completed`).
- **Privacy**: No browser fingerprinting, no raw IP persistence, no appointment management tokens. Anonymous session hashing (`SHA-256`) is gated behind `sessionConsentGranted` and `ANALYTICS_ANONYMOUS_SESSIONS_ENABLED`.
- **Campaigns & Attribution (`src/modules/attribution/attribution.service.ts`)**: Server-resolved tracked links (`GET /api/public/links/[shortCode]`) prevent open redirects; `recordConversionAttributionTx` captures immutable `first_touch` and `last_touch` snapshots within `ANALYTICS_ATTRIBUTION_WINDOW_DAYS`.
- **Metrics & Reports (`metrics.registry.ts`, `analytics.service.ts`, `report.service.ts`)**: Zero-denominator rates return `null`, zero-previous period comparisons return `percentageChange: null`, social/revenue metrics are explicitly reported as unavailable, and CSV exports escape formula-injection prefixes.

