# Target Backend API Contract (Phase R0)

## Existing Reusable Endpoints (B0–B9)
- Auth & Health: `GET /api/health`, `GET /api/health/ready`, `GET /api/auth/me`, `POST /api/webhooks/clerk`
- Organizations & Members: `GET/POST /api/organizations`, `GET/PATCH /api/organizations/[organizationId]`, `GET .../members`, `PATCH/DELETE .../members/[membershipId]`
- CRM & Engagement: `.../contacts/**`, `.../leads/**`, `.../conversations/**`, `.../tasks/**`, `.../notifications/**`, `.../contacts/[contactId]/consents/**`
- AI, Knowledge, Automations & Widget: `.../ai/agents/**`, `.../conversations/[id]/ai/process`, `.../knowledge/**`, `.../automations/**`, `.../audit-logs`, `.../widget`, `/api/widget/[publicId]/{sessions,messages}`

## New Endpoints Required (R1–R8)
- **R1 (Professional & Brand Passport):** `GET/POST/PATCH .../professionals`, `GET/POST/PATCH .../brand-passport`, `POST .../brand-passport/submit`, `POST .../brand-passport/approve`, `GET .../verticals`
- **R2 (Credentials, Disclosures, Assets, Facts):** `GET/POST/PATCH .../credentials`, `POST .../credentials/[id]/{evidence,review}`, `GET/POST .../disclosures`, `GET/POST .../brand-facts`, `GET/POST .../brand-assets`, `GET/POST .../testimonials`
- **R3 (Trust Page & Public Profile):** `GET/POST/PATCH .../trust-page`, `POST .../trust-page/{publish,unpublish}`, `GET /api/public/profiles/[slug]` (public, allowlisted snapshot only), `GET /api/public/profiles/[slug]/qr`
- **R4 (Content Studio & AI Brand Twin):** `GET/POST/PATCH .../contents`, `POST .../contents/generate`, `GET/POST .../content-templates`
- **R5 (Compliance Preflight & Approval):** `POST .../contents/[id]/preflight`, `POST .../contents/[id]/{approve,reject,publish}`
- **R6 (Public Lead Capture & Appointments):** `POST /api/public/profiles/[slug]/enquiries` (consent-aware), `GET/POST .../availability`, `GET /api/public/profiles/[slug]/slots`, `POST /api/public/profiles/[slug]/appointments`, `GET/POST .../appointments/[id]/{confirm,cancel,reschedule,attend}`
- **R7 (Campaigns, Attribution & Analytics):** `GET/POST .../campaigns`, `POST /api/public/track/[trackingCode]`, `GET .../analytics/overview`, `POST .../reports/monthly`
- **R8 (Platform Admin):** `GET/PATCH /api/platform/organizations`, `GET/POST /api/platform/review-queue/{credentials,brands,contents}` (platform-admin/reviewer RBAC + audit logged)

