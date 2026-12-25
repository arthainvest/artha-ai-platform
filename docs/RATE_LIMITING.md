# Rate Limiting (Phase B9)

Implemented in `src/lib/rate-limit.ts` using PostgreSQL `rate_limits` atomic bucket upserts (`INSERT ... ON CONFLICT (bucket_key) DO UPDATE`).

## Policies
- `read`: 120 / 60s (fail-open if DB unreachable)
- `mutation`: 60 / 60s (fail-open)
- `ai_process`: 20 / 60s (fail-closed)
- `knowledge_search`: 40 / 60s (fail-open)
- `document_upload`: 15 / 60s (fail-closed)
- `document_process`: 15 / 60s (fail-closed)
- `org_create`: 5 / 3600s (fail-closed)
- `widget_public`: 30 / 60s (fail-closed)
- `communication_sensitive`: 20 / 60s (fail-closed)

## Reverse-Proxy IP Trust
`TRUST_PROXY_HEADERS` defaults to `false`. Set to `true` only behind a trusted reverse proxy (e.g., Vercel, Cloudflare) that overwrites `x-real-ip` / `x-forwarded-for`.

