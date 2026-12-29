# Product Vision (Phase R0 Realignment)

## Core Positioning
The platform (internal working name: **Artha AI**, parent company: **ArthaInvest Capital**; final public name pending) is a **multi-tenant digital branding, trust, content, and business growth platform** for financial professionals and small financial-services firms.

It is **not** primarily a generic CRM, generic chatbot, generic AI writer, portfolio manager, or financial transaction platform.

## Core Value Loop
**Look professional → establish trust → publish content → capture enquiries → respond → book appointments → measure business results → automate follow-ups.**

## Target Verticals
- **V1 Target Vertical:** Mutual Fund Distributors (MFDs).
- **Future Verticals (Shared Core + Vertical Registry):** Insurance advisors, wealth advisors, financial planners, chartered accountants, loan consultants/DSAs, and multi-advisor firms.

## Central Architectural Entity: Brand Passport
All public identity, Trust Pages, AI Brand Twin generation, compliance preflight, and growth workflows derive from the **Brand Passport** (`Organization -> Professional -> Brand Passport -> Credential Vault -> Approved Brand Facts -> Digital Trust Page -> AI Brand Twin -> Content Studio -> Compliance Preflight -> Human Approval -> Publication -> Lead Capture -> Appointment -> Growth Attribution -> Analytics`).

## Identity Separation
1. **Platform Administrators / Reviewers** (cross-tenant governance with strict audit logging)
2. **Organization Owners / Administrators** (firm settings, billing/membership)
3. **Financial Professionals** (Brand Passport, credentials, content, appointments)
4. **Team Members / Content Contributors** (drafting, operational follow-up)
5. **Prospective Customers & Anonymous Public Visitors** (Trust Page, enquiry, booking)

