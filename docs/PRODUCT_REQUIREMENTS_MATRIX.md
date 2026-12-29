# Client Requirements Traceability Matrix (Phase R0)

Statuses: `IMPLEMENTED` | `PARTIALLY_IMPLEMENTED` | `MISSING` | `MISALIGNED` | `DEFERRED` | `UNVERIFIED`

| Req ID | Requirement | Scope | Status | Existing Evidence | Missing / Required Work | Phase |
|---|---|---|---|---|---|---|
| IDENTITY-01 | Registration, login & verified user sync | V1 | IMPLEMENTED | `src/modules/identity/`, `src/app/api/webhooks/clerk/route.ts` | Professional onboarding flow | R1 |
| IDENTITY-02 | Multi-tenant organizations & memberships | V1 | IMPLEMENTED | `src/modules/organizations/`, `organization_memberships` | Distinguish solo practice vs firm | R1 |
| IDENTITY-03 | Professional profile & onboarding | V1 | MISSING | None | `professionals` table + onboarding API | R1 |
| IDENTITY-04 | Platform admin vs org admin separation | V1 | MISSING | None | `platform_roles` + audit-logged governance | R8 |
| BRAND-01 | Brand Passport core & draft/approved versions | V1 | MISSING | None | `brand_passports`, `brand_passport_versions` | R1 |
| BRAND-02 | Brand assets, colors, typography & CTAs | V1 | MISSING | None | `brand_assets` + asset upload | R2 |
| BRAND-03 | Approved Brand Facts | V1 | MISSING | None | `approved_brand_facts` | R2 |
| CREDENTIAL-01 | Credential Vault & verification provenance | V1 | MISSING | None | `credentials`, `credential_evidence` | R2 |
| CREDENTIAL-02 | Disclosures & version invalidation | V1 | MISSING | None | `disclosures`, `disclosure_versions` | R2 |
| TRUST-01 | Digital Trust Page, slugs & snapshots | V1 | MISSING | None | `trust_pages`, `trust_page_versions` | R3 |
| TRUST-02 | QR profile & digital business card | V1 | MISSING | None | Stable URL QR & derived card DTO | R3 |
| TRUST-03 | Approved testimonials | V1 | MISSING | None | `testimonials` with approval gate | R2 |
| WEBSITE-01 | Structured public website/profile | V1 | MISSING | None | Derived from Trust Page snapshot | R3 |
| WEBSITE-02 | Custom domains | Future | DEFERRED | None | DNS/TLS verification post-V1 | Post-V1 |
| CONTENT-01 | Content Studio (LinkedIn/IG/reel/blog/WA) | V1 | MISSING | None | `contents`, `content_versions` | R4 |
| CONTENT-02 | Content templates & versioning | V1 | MISSING | None | `content_templates` | R4 |
| CONTENT-03 | Regional-language content | Future | DEFERRED | None | Multilingual prompt packs | Post-V1 |
| CONTENT-04 | Canva rendering & social auto-publishing | Future | DEFERRED | None | Canva/LinkedIn/Meta APIs | Post-V1 |
| AI-01 | AI runtime, safety, RAG & execution leases | V1 | IMPLEMENTED | `src/modules/ai/`, `src/modules/knowledge/` | Reuse as Brand Twin engine | R4 |
| AI-02 | AI Brand Twin (`BrandContextBuilder`) | V1 | PARTIALLY_IMPLEMENTED | `ai.context.ts`, `ai_agents` | Ground in Brand Passport & facts | R4 |
| AI-03 | Optional public website chat widget | V1 | IMPLEMENTED | `src/modules/widget/`, `/api/widget/[publicId]/*` | Optional embed in Trust Page | R3 |
| COMPLIANCE-01 | Compliance Preflight (GREEN/AMBER/RED) | V1 | MISSING | `ai.safety.ts` (basic redaction only) | Deterministic + AI compliance engine | R5 |
| COMPLIANCE-02 | Version-bound human content approval | V1 | PARTIALLY_IMPLEMENTED | `knowledge.approval.ts` (KB docs only) | `content_approvals` + invalidation | R5 |
| LEAD-01 | Internal contacts, leads & activities | V1 | IMPLEMENTED | `src/modules/contacts/`, `leads/`, `activities/` | Reposition as enquiry pipeline | R6 |
| LEAD-02 | Public Trust Page lead capture & attribution | V1 | PARTIALLY_IMPLEMENTED | `leads` table has `source` | Public Trust Page lead endpoint | R6 |
| LEAD-03 | WhatsApp CTA deep-link & click tracking | V1 | MISSING | None | Tracked CTA redirect/event | R3/R6 |
| APPOINTMENT-01 | Availability, booking & reminders | V1 | MISSING | `tasks` / `task_reminders` (reusable) | `availability_schedules`, `appointments` | R6 |
| APPOINTMENT-02 | External Google/Microsoft calendar sync | Future | DEFERRED | None | OAuth calendar adapters | Post-V1 |
| ATTRIBUTION-01 | Content -> Click -> Lead -> Appt -> Client | V1 | MISSING | None | `campaigns`, `attribution_records` | R7 |
| ATTRIBUTION-02 | Multi-tier referrals & cross-channel | Future | DEFERRED | None | Referral engine | Post-V1 |
| ANALYTICS-01 | V1 growth metrics & monthly report | V1 | MISSING | None | Derived SQL/event aggregations | R7 |
| ANALYTICS-02 | Time-saved estimates & advanced BI | Future | DEFERRED | None | Post-V1 analytics | Post-V1 |
| ADMIN-01 | Org settings, members & AI agent admin | V1 | IMPLEMENTED | `organization.admin.ts`, `ai.admin.ts` | Integrate with Brand Passport | R1/R8 |
| ADMIN-02 | Platform admin console & review queues | V1 | MISSING | None | Cross-tenant review endpoints | R8 |
| AUTOMATION-01 | Durable outbox, workers, reminders & notifs | V1 | IMPLEMENTED | `events/`, `automations/`, `tasks/`, `notifications/` | Add R1–R7 domain events | R8 |
| AUTOMATION-02 | Product-specific onboarding/report rules | V1 | PARTIALLY_IMPLEMENTED | `automations/` engine | Prebuilt MFD/content rule templates | R8 |
| SECURITY-01 | RBAC, rate limit, webhook dedup, audit API | V1 | IMPLEMENTED | `authorization/`, `rate-limit.ts`, `audit-logs/` | Add new R1–R8 permissions | R1–R9 |
| SECURITY-02 | Consent management & policy engine | V1 | IMPLEMENTED | `src/modules/consent/`, `communications/` | Bind to public lead capture | R6 |
| SECURITY-03 | PostgreSQL Row Level Security (RLS) | V1 | MISSING | App-level filtering + composite FKs only | Non-bypass role + `SET LOCAL` RLS | R9 |
| SECURITY-04 | Live DB, S3 SigV4 & `pnpm audit` | V1 | UNVERIFIED | `tests/db-integration.test.ts` (skipped), `s3-document-storage.ts` | Run against live test DB & CI | R9/R10 |
| INTEGRATION-01 | Email delivery adapter (Resend) | V1 | IMPLEMENTED | `src/modules/notifications/providers/email.provider.ts` | Live domain verification | R10 |
| INTEGRATION-02 | Live WhatsApp Cloud API messaging | Future | DEFERRED | `whatsapp.foundation.ts` | Meta Business & template approval | Post-V1 |
| INTEGRATION-03 | Razorpay billing | Future | DEFERRED | None | Billing integration post-V1 | Post-V1 |
| VERTICAL-01 | MFD vertical registry & rules | V1 | MISSING | None | Typed vertical registry | R1 |
| VERTICAL-02 | Insurance, Wealth, CA, DSA verticals | Future | DEFERRED | None | Vertical pack extensions | Post-V1 |

## Summary Counts
- **IMPLEMENTED:** 10 (`IDENTITY-01`, `IDENTITY-02`, `AI-01`, `AI-03`, `LEAD-01`, `ADMIN-01`, `AUTOMATION-01`, `SECURITY-01`, `SECURITY-02`, `INTEGRATION-01`)
- **PARTIALLY_IMPLEMENTED:** 4 (`AI-02`, `COMPLIANCE-02`, `LEAD-02`, `AUTOMATION-02`)
- **MISSING:** 20 (`IDENTITY-03`, `IDENTITY-04`, `BRAND-01..03`, `CREDENTIAL-01..02`, `TRUST-01..03`, `WEBSITE-01`, `CONTENT-01..02`, `COMPLIANCE-01`, `LEAD-03`, `APPOINTMENT-01`, `ATTRIBUTION-01`, `ANALYTICS-01`, `ADMIN-02`, `SECURITY-03`, `VERTICAL-01`)
- **DEFERRED:** 10 (`WEBSITE-02`, `CONTENT-03`, `CONTENT-04`, `APPOINTMENT-02`, `ATTRIBUTION-02`, `ANALYTICS-02`, `INTEGRATION-02`, `INTEGRATION-03`, `VERTICAL-02`, plus `MISALIGNED` count = 0 because generic CRM/chatbot modules are retained as supporting infrastructure rather than primary UI)
- **UNVERIFIED:** 1 (`SECURITY-04`)

