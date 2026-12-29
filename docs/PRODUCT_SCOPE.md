# Product Scope & Boundary Reconciliation (Phase R0)

## 1. V1 Mandatory Scope
- Registration, login, and professional onboarding (MFD vertical).
- Brand Passport (draft/approved versioning, assets, tone, services, CTA).
- Credential Vault (ARN/EUIN/registrations, private evidence, disclosures).
- Digital Trust Page (public slug, approved snapshot, QR profile, WhatsApp CTA).
- Lead capture (Trust Page enquiry form, source attribution, consent capture).
- Appointment booking (availability, double-booking prevention, reminders).
- AI Brand Twin & Content Studio (text/carousel/reel/blog/WhatsApp drafts).
- Compliance Preflight (`GREEN` / `AMBER` / `RED`) + version-bound human approval.
- Basic growth analytics & monthly report.
- Platform/customer administration, template management, onboarding/delivery automation.

## 2. Future Product Extensions (Post-V1)
- Insurance, Wealth, Financial Planning, CA, and Loan/DSA vertical packs.
- Multi-advisor team hierarchies and advanced referral tracking.
- Cross-channel attribution, custom domains, and automated social-media publishing.
- External calendar sync (Google/Microsoft), Razorpay billing, regional-language packs, Canva API rendering, and 3D experiences.

## 3. Explicitly Excluded
- Portfolio management, mutual fund transactions, SIP execution, investor transaction apps.
- Generic CRM or generic AI writer positioning.
- Autonomous financial advice or automatic legal compliance guarantees.

## 4. Ambiguity Reconciliations (Client Confirmation Required)
1. **Payments (Razorpay):** Appears in wider workflow; **recommended deferred** from V1 core unless needed for SaaS subscription checkout.
2. **WhatsApp CTA vs Cloud API:** V1 uses `wa.me` deep-link CTA with click tracking; live Meta WhatsApp Cloud API messaging remains **deferred**.
3. **Regional Languages:** Prompt templates support language parameters, but V1 ships English-first unless specific regional languages are confirmed.
4. **Website/Profile vs Full Builder:** V1 generates a structured, block-based Digital Trust Page from Brand Passport; no drag-and-drop website builder.
5. **Content Delivery vs Social Auto-Publishing:** V1 delivers approved copy/specs for manual posting; direct Meta/LinkedIn API scheduling is **deferred**.
6. **Calendar Sync:** V1 uses internal availability slots; Google/Microsoft OAuth sync is **deferred**.
7. **Referrals:** Basic source field on leads in V1; full multi-tier referral attribution is **deferred**.

