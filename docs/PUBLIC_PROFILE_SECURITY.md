# Public Profile Security Architecture (Phase R3)

## Core Security Guarantees
1. **Published Snapshot Isolation**: Public endpoints (`GET /api/public/trust-pages/[slug]`, `GET /api/public/identity/[publicId]`) never read live `draft` Brand Passports, pending/rejected credentials, unapproved brand facts, or internal review notes. They serve only immutable `trust_page_versions.snapshot` records.
2. **No Internal Identifier Leakage**: Public responses strip internal user IDs, organization membership data, audit logs, and storage bucket keys.
3. **Reserved Slug Protection & Anti-Hijacking**: `normalizeAndValidateSlug` rejects reserved system routes (`api`, `admin`, `app`, `public`, `health`, `webhooks`, etc.) and enforces lowercase alphanumeric hyphenated format. Retired slugs are recorded in `trust_page_slug_history` to prevent impersonation.
4. **RFC 6350 vCard Injection Prevention**: `escapeVCardValue` escapes backslashes, semicolons, commas, and newlines before assembling `.vcf` payloads.
5. **WhatsApp Link Sanitization**: `buildWhatsAppClickToChatUrl` validates E.164-like digits and encodes prefilled messages with `encodeURIComponent`.
6. **Public Brand Asset Access**: `GET /api/public/trust-pages/[slug]/assets/[assetId]` verifies the requested `assetId` is explicitly referenced in the published snapshot before streaming bytes with `X-Content-Type-Options: nosniff`.
7. **Rate Limiting & Fail-Closed RLS**: Public routes apply IP-based rate limiting; private routes enforce Clerk session verification, RBAC (`trust_pages:*`), and PostgreSQL RLS.

