# V1 Target Acceptance Criteria (Phase R0)

> **Status:** Target specification for R1–R10. Not yet implemented in the current B0–B9 codebase.

1. Professional registers/logs in via Clerk and creates/joins an organization (R1).
2. Professional profile created and `mfd` vertical selected (R1).
3. Brand Passport draft completed, credentials (ARN/EUIN) + private evidence submitted, brand assets/disclosures/facts configured (R1–R2).
4. Reviewer approves Brand Passport and credentials; unapproved credentials remain excluded from public display (R2).
5. Digital Trust Page published at unique public slug with approved snapshot, QR URL, and WhatsApp CTA (R3).
6. AI Brand Twin generates a LinkedIn post about SIP discipline grounded in approved Brand Passport + RAG (R4).
7. Compliance Preflight evaluates draft (`GREEN`/`AMBER`/`RED`); human reviewer approves exact `content_version_id` (R5).
8. Prospective customer clicks tracked link, views Trust Page, submits enquiry with consent, and books an available appointment without double-booking (R6–R7).
9. Follow-up task/reminder & advisor notification fire via durable outbox/workers; attendance & conversion update growth analytics and monthly report (R6–R8).
10. Audit history records all mutations; another organization cannot access any private records (verified via RBAC + RLS in R9–R10).

