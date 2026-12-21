# Artha AI — Authentication & Identity Synchronization

## Clerk Integration

Artha AI uses `@clerk/nextjs` (`^7.15.3`) with Next.js 16 App Router:

- **Proxy (`src/proxy.ts`):** Uses `clerkMiddleware` and `createRouteMatcher` to enforce an outer authentication boundary on non-public routes (`/`, `/api/health`, `/api/webhooks/clerk` are public; all other `/api/*` routes return `401 UNAUTHENTICATED` when unauthenticated).
- **Defense in Depth:** `src/proxy.ts` is never the sole security boundary. Every protected Route Handler invokes `requireAuthenticatedUser()` on the server.
- **Server Identity Helpers (`src/lib/auth/`):**
  - `clerk.ts`: Calls `auth()` and `currentUser()` on the server and extracts verified primary email and display name via `extractVerifiedClerkIdentity()`.
  - `session.ts`: `getSessionIdentity()` and `requireSessionIdentity()`.
  - `current-user.ts`: `getCurrentApplicationUser()` and `requireCurrentApplicationUser()`.

## Environment Variables (Pending Manual Configuration)

Add the following to `.env.local` (see `.env.example`):

```env
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
CLERK_WEBHOOK_SECRET=
```

All builds, linting, typechecking, and mocked unit tests run without live Clerk credentials.

## Local Identity Synchronization

Clerk is the identity provider; PostgreSQL `users` (`src/db/schema/users.ts`) is the application user record:

- `syncVerifiedIdentity()` (`src/modules/identity/identity.service.ts`) requires a verified primary email (`emailVerified: true`) and a valid `providerUserId`.
- `upsertUserByExternalAuthId()` atomically upserts by `external_auth_id` (`ON CONFLICT (external_auth_id) WHERE external_auth_id IS NOT NULL DO UPDATE`), preventing race-condition duplicates during concurrent provisioning.
- **Safe Linking Rule:** We never match or overwrite an existing local user by email alone. An email collision under a different `external_auth_id` throws `ConflictError` (`409`).
- **Account Status Enforcement:** If a local user has `status !== "active"` (e.g., `disabled`), `syncVerifiedIdentity()` throws `ForbiddenError` (`403`) even if the Clerk session is valid.

## Clerk Webhook Foundation

- `POST /api/webhooks/clerk` verifies Svix signatures using `verifyWebhook(request, { signingSecret })` from `@clerk/nextjs/webhooks` with `CLERK_WEBHOOK_SECRET`.
- Unsigned or invalidly signed payloads are rejected with HTTP `400`.
- `user.created` and `user.updated` sync verified identities idempotently; `user.deleted` marks the local user `disabled`.
- Webhook endpoint registration in the Clerk Dashboard is **pending manual configuration**.

