# Target Domain Model (Phase R0)

## Design Principles
1. **Brand Passport at the Center:** `organizations -> professionals -> brand_passports -> brand_passport_versions` is the authoritative source for public Trust Pages, AI Brand Twin, and compliance preflight.
2. **Reuse Existing Tables:** Existing `organizations`, `users`, `organization_memberships`, `contacts`, `leads`, `lead_activities`, `conversations`, `messages`, `ai_agents`, `knowledge_documents`, `domain_events`, `automation_rules`, `follow_up_tasks`, `notifications`, `consent_records`, and `audit_logs` are preserved and linked via composite `(organization_id, ...)` foreign keys.
3. **Public vs Private Separation:** Public Trust Pages read only from approved `trust_page_versions` snapshots; private `credential_evidence` and customer CRM data are never exposed publicly.

## Mermaid ER Diagram

```mermaid
erDiagram
    organizations ||--o{ professionals : employs
    organizations ||--o{ brand_passports : owns
    professionals ||--o{ brand_passports : authors
    brand_passports ||--o{ brand_passport_versions : versions
    brand_passports ||--o{ brand_assets : has
    brand_passports ||--o{ approved_brand_facts : grounds
    brand_passports ||--o{ credentials : holds
    credentials ||--o{ credential_evidence : backed_by
    brand_passports ||--o{ disclosures : requires
    disclosures ||--o{ disclosure_versions : versions
    brand_passports ||--o{ testimonials : displays
    brand_passports ||--o{ trust_pages : publishes_to
    trust_pages ||--o{ trust_page_versions : snapshots
    brand_passports ||--o{ contents : generates
    contents ||--o{ content_versions : versions
    content_versions ||--o{ compliance_reviews : checked_by
    content_versions ||--o{ content_approvals : approved_by
    trust_pages ||--o{ leads : captures
    professionals ||--o{ availability_schedules : configures
    professionals ||--o{ appointments : hosts
    leads ||--o{ appointments : books
    contents ||--o{ campaigns : promoted_via
    campaigns ||--o{ attribution_records : attributes
    leads ||--o{ attribution_records : linked_to
```

## Entity Summary & Planned Phases
- **R1 (`professionals`, `brand_passports`, `brand_passport_versions`):** Core professional identity, MFD vertical selection, draft/approved Brand Passport snapshots.
- **R2 (`brand_assets`, `approved_brand_facts`, `credentials`, `credential_evidence`, `disclosures`, `disclosure_versions`, `testimonials`):** Verified/approved trust artifacts; private evidence stored in private object storage.
- **R3 (`trust_pages`, `trust_page_versions`):** Public slug registry, approved public snapshots, derived QR/digital business card.
- **R4 (`content_templates`, `contents`, `content_versions`):** AI Brand Twin & Content Studio drafts with Brand/Credential/Disclosure provenance.
- **R5 (`compliance_reviews`, `compliance_findings`, `content_approvals`):** GREEN/AMBER/RED preflight and version-bound human approval.
- **R6 (`availability_schedules`, `appointments`):** Public lead capture (reusing `contacts`, `leads`, `consent_records`) and double-booking-safe appointment slots.
- **R7 (`campaigns`, `attribution_records`):** Tracked links, first/last-touch attribution, and derived growth analytics.
- **R8 (`platform_roles`):** Platform admin & reviewer governance with cross-tenant audit logging.

