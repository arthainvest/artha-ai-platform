# Existing Module Disposition Audit (Phase R0)

| Module (`src/modules/`) | Disposition | Rationale & Realignment Plan |
|---|---|---|
| `identity` & `authorization` | **RETAIN & EXTEND** | Reuse Clerk verification, user sync, and RBAC; add `platform_admin` / `platform_reviewer` and Brand/Content permissions. |
| `organizations` | **RETAIN & EXTEND** | Reuse org/membership management; distinguish solo professional practice vs multi-advisor firm. |
| `contacts`, `leads`, `activities` | **RETAIN & REFACTOR** | Reposition as enquiry/prospect capture & growth pipeline; do not expose generic CRM as primary product. |
| `products` (`src/db/schema/products.ts`) | **DEACTIVATE (Keep Schema)** | Financial product catalogue is not needed for V1 Brand Passport; keep table untouched to avoid destructive migration, do not expose in V1 UI. |
| `conversations`, `messages`, `handoff`, `channels` | **RETAIN** | Supporting enquiry & advisor follow-up infrastructure; no longer the architectural center. |
| `ai` | **RETAIN & EXTEND** | Reuse Anthropic provider, safety, redaction, and `ai_execution_runs` leases; add `BrandContextBuilder` for AI Brand Twin. |
| `knowledge` | **RETAIN & EXTEND** | Reuse ingestion, chunking, hybrid RAG, and approval; fix PDF parser limitations & S3 SigV4 in R9. |
| `events` & `automations` | **RETAIN & EXTEND** | Reuse transactional outbox and `FOR UPDATE SKIP LOCKED` worker; add R1–R7 domain events and V1 templates. |
| `tasks` & `notifications` | **RETAIN & EXTEND** | Reuse for content approval, appointment reminders, lead alerts, and monthly reports. |
| `consent` & `communications` | **RETAIN & EXTEND** | Reuse append-only consent & policy engine for public Trust Page lead capture. |
| `widget` | **RETAIN** | Optional chat widget on published Digital Trust Pages. |
| `audit` | **RETAIN & EXTEND** | Reuse for Brand Passport, credential, content approval, and platform admin audit trails. |

