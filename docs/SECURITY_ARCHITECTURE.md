# Security Architecture (Phase B9)

- **Authentication:** Clerk server-side session verification (`src/proxy.ts` + `requireAuthenticatedUser`), local user sync by `external_auth_id`, active user enforcement, and Svix-verified + `svix-id`-deduplicated Clerk webhooks.
- **Authorization & Multi-Tenant Isolation:** Application-level tenant isolation across 5 roles (`owner`, `admin`, `manager`, `agent`, `viewer`) via `authorizeOrganizationRequest` and composite `(organization_id, ...)` foreign keys. PostgreSQL RLS is **not** enabled; isolation is enforced at the service/repository and composite-FK layers.
- **API Security:** Bounded JSON body parsing (1 MB default), strict Zod schemas, HTTP security headers (`next.config.ts`), and `no-store` caching on `/api/*`.
- **AI Safety:** Immutable financial-safety system prompt, untrusted-data framing for customer messages & retrieved RAG chunks, code-enforced tool allowlists, PII redaction, and human escalation.

