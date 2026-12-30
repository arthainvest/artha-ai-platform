# Credential, Disclosure, Fact, Asset & Testimonial API (Phase R2)

Base path: `/api/organizations/[organizationId]/professionals/[professionalId]`

- `GET / POST /credentials`, `GET / PATCH /credentials/[credentialId]`
- `POST /credentials/[credentialId]/{submit,approve,reject,revoke,archive}`
- `GET / POST /credentials/[credentialId]/evidence` (`credentials:read_evidence` / `credentials:update`)
- `GET / POST /disclosures`, `POST /disclosures/[disclosureId]/{submit,approve,reject,withdraw}`
- `GET / POST /brand-facts`, `POST /brand-facts/[factId]/{submit,approve,reject,withdraw}`
- `GET / POST /brand-assets`, `POST /brand-assets/[assetId]/{approve,revoke}`
- `GET / POST /testimonials`, `POST /testimonials/[testimonialId]/{submit,approve,reject,withdraw}`
- `GET /trust-readiness` (`professionals:read`)

