# Client Decisions Required (Phase R0)

| # | Decision | Why It Matters | Recommended Default | Blocks R1? |
|---|---|---|---|---|
| 1 | Final public product name | Affects branding, domains, and email headers | Keep `Artha AI` internally until decided | No |
| 2 | Supabase PostgreSQL vs Neon | Client prefers Supabase; current code uses Neon/Postgres URL | Either works with Drizzle; **Supabase Postgres + Drizzle** if RLS/Supabase DB preferred | No (both are Postgres) |
| 3 | Supabase Auth vs Clerk | Clerk is already implemented and tested in B2/B9 | **Retain Clerk** to fit ₹20k–₹25k budget | Yes (if switching to Supabase Auth) |
| 4 | n8n vs existing durable workers | B7/B8 workers are already built and tested | **Retain existing workers** for V1 | No |
| 5 | Hosting provider (Vercel vs Netlify) | Workers cannot run on serverless Netlify/Vercel functions | **Vercel (Web) + Railway/Fly (Workers)** | No |
| 6 | Initial MFD onboarding fields | Determines required `professionals` & `brand_passports` fields | Name, ARN/EUIN, city, bio, services, disclosures | Soft (start with core MFD fields) |
| 7 | Credential verification owner | Who approves ARN/EUIN: platform reviewer or self-attestation? | **Platform reviewer** (`internally_approved`) | No (R2) |
| 8 | Content approval owner | Solo professional self-approval vs platform compliance review | **Configurable per org**; human approval mandatory | No (R5) |
| 9 | Regional languages in V1 | Scope & prompt testing | **English-first in V1**; regional packs post-V1 | No |
| 10 | Website customization depth | Structured Trust Page vs custom builder | **Structured block-based Trust Page** | No |
| 11 | WhatsApp CTA vs Cloud API | Cloud API requires Meta Business verification | **V1: `wa.me` CTA click tracking**; Cloud API deferred | No |
| 12 | Razorpay in V1 | Adds billing scope outside core Brand Passport | **Defer from V1** unless subscription checkout required | No |
| 13 | Canva integration | Canva API requires partner/app approval | **Defer**; V1 outputs structured copy + visual specs | No |
| 14 | Appointment calendar sync | Google/Microsoft OAuth adds complexity | **V1: internal slots**; external sync deferred | No |
| 15 | Platform staff tenant access | Privacy & audit boundaries | **Audit-logged review queue only**, no unrestricted impersonation | No (R8) |
| 16 | V1 budget (₹20k–₹25k) scope | Prevents over-building | Prioritize R1–R7 core; defer R8+ extras if needed | No |

