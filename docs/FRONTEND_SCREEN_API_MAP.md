# Frontend Screen-to-API Mapping (Phase R10)

| Screen Group | Screen | Primary Endpoints | Required Permission / Auth | Key States |
| :--- | :--- | :--- | :--- | :--- |
| **Auth** | Sign In / Org Switcher | `GET /api/auth/me`, `GET / POST /api/organizations` | Authenticated | Loading, No Org, Suspended Org |
| **Onboarding** | Vertical & Professional Setup | `GET /api/verticals`, `POST /api/organizations/[orgId]/professionals`, `GET .../onboarding` | `professionals:create` | Incomplete, Active |
| **Onboarding** | Brand Passport | `GET / PATCH .../brand-passport/draft`, `POST .../submit`, `POST .../approve` | `brand_passport:*` | Draft, Submitted, Approved, 409 Revision |
| **Trust** | Credential Vault & Facts | `GET / POST .../credentials`, `POST .../credentials/[id]/evidence`, `GET / POST .../disclosures`, `.../brand-facts`, `.../brand-assets` | `credentials:*`, `disclosures:*`, `brand_facts:*`, `brand_assets:*` | Draft, Internally Approved, Expired/Revoked |
| **Workspace** | Digital Trust Page | `GET / POST .../trust-page`, `PATCH .../draft`, `PATCH .../slug`, `GET .../readiness`, `POST .../trust-page/publish` | `trust_pages:*` | Readiness Blockers, Published, Unpublished |
| **Workspace** | Content Studio | `GET / POST .../contents`, `POST .../[id]/generate`, `PATCH .../[id]`, `GET .../export` | `content:*` | Generating, Ready for Review, Draft Banner |
| **Workspace** | Compliance Review | `POST .../preflight`, `POST .../review`, `GET .../compliance/reviews`, `POST .../acknowledge`, `POST .../decision`, `POST .../publication` | `compliance:*`, `content:authorize_publication` | GREEN, AMBER, RED, Self-Approval 403 |
| **Workspace** | Leads & Enquiries | `GET .../enquiries`, `GET / POST .../leads`, `GET .../contacts` | `enquiries:read`, `leads:*`, `contacts:*` | Ambiguous Match, Active, Converted |
| **Workspace** | Appointments | `GET / POST .../appointment-types`, `GET / POST .../availability`, `GET / POST .../appointments`, `POST .../[action]` | `appointments:*`, `availability:*` | Slot Conflict 409, Cancelled, Rescheduled |
| **Workspace** | Growth & Reports | `GET .../analytics`, `GET / POST .../campaigns`, `GET / POST .../growth-reports`, `GET .../export` | `analytics:read`, `campaigns:*`, `growth_reports:*` | Zero Denominator (`null`), Partial Period |
| **Workspace** | Automation | `GET / POST .../automation-templates`, `GET / POST .../automations` | `automations:read`, `automations:manage` | Draft Template, Active, Failed Run |
| **Public** | Trust Page & Card | `GET /api/public/trust-pages/[slug]`, `GET /api/public/identity/[publicId]`, `.../contact.vcf`, `.../qr` | Public (Rate-Limited) | Not Found 404, QR `pngSupported: false` |
| **Public** | Enquiry & Booking | `POST .../enquiries`, `GET .../appointment-types`, `GET .../availability`, `POST .../appointments`, `GET / POST /api/public/appointments/manage/[token]` | Public + Bearer Token | 400 Validation, 409 Slot Taken, 403 Token |
| **Platform** | Admin & Review Queues | `GET /api/platform/me`, `GET /api/platform/organizations`, `POST .../organizations/[id]`, `POST .../review-assignments`, `POST .../credential-reviews/[id]`, `GET / POST /api/platform/operations`, `GET /api/platform/audit` | `platform_admin` / `platform_reviewer` | 403 Non-Platform, Last Admin 409 |

