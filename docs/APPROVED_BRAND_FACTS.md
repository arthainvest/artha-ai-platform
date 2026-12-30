# Approved Brand Facts & Claim Controls (Phase R2)

- **Tables:** `approved_brand_facts`, `brand_fact_versions`.
- **Sensitive Claims:** `clients_served`, `aum_claim`, `award`, and `achievement` require `evidenceReference` and cannot be self-approved by the submitter.
- **Financial Safety:** `PROHIBITED_CLAIM_PATTERN` blocks guaranteed-return and risk-free performance claims at creation time.
- **Withdrawal:** Withdrawn facts emit `brand_fact.withdrawn` + `professional.trust_context_changed` and are excluded from `getTrustedProfessionalContext`.

