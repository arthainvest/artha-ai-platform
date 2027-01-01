# Frontend Architecture (Phase F0)

## 1. Directory Structure

```text
src/
  app/
    (auth)/         # Authentication & organization selection layouts (F1)
    (workspace)/    # Professional workspace route group (F1–F9)
    (platform)/     # Platform administration route group (F10)
    (public)/       # Public Digital Trust Page & booking route group (F3, F7)
    api/            # Existing backend REST API routes (preserved)
    dev/ui/         # Development-only component showcase & workspace preview
  components/
    ui/             # Accessible Radix + Tailwind primitives
    shared/         # Reusable application components (PageHeader, DataTable, StatusBadge, etc.)
    feedback/       # Empty, Error, Loading, Forbidden, FeatureUnavailable, ProviderUnavailable states
    forms/          # FormField and FormErrorBanner
    layout/         # WorkspaceShell, PlatformShell, AppHeader, Breadcrumbs
    providers/      # AppProviders (Clerk + TanStack Query + Tooltip + Sonner)
    dev/            # Development-only showcase and workspace preview views
  config/
    brand.ts        # Centralized provisional branding (Artha AI / ArthaInvest Capital)
    navigation.ts   # Typed workspace & platform navigation configuration
  lib/
    api/            # Typed API client, error normalization, auth discovery contracts
    query/          # TanStack QueryClient config and tenant-scoped query keys
    auth/           # Presentation-only client permission & entitlement helpers
    dev/            # Development-only synthetic fixture loader (guarded)
    utils.ts        # Tailwind class merge helper (cn)
```

## 2. Route Group Architecture

- `(auth)`: Centered card layout with `BrandMark` for sign-in, sign-up, and organization selection (Phase F1).
- `(workspace)`: Professional workspace routes using `WorkspaceShell` (Phases F1–F9).
- `(platform)`: Platform governance routes using `PlatformShell` (Phase F10).
- `(public)`: Public Digital Trust Page, digital card, and booking routes (Phases F3, F7).
- `dev/ui`: Explicitly gated by `process.env.NODE_ENV === "development"` in `src/app/dev/ui/layout.tsx` (returns `notFound()` in production) and `src/proxy.ts`.

## 3. Server and Client Component Boundaries

- Layouts, pages, and static shells are **React Server Components** by default.
- `"use client"` is restricted to interactive primitives (Radix wrappers, `AppProviders`, `WorkspaceShell`, `PlatformShell`, `AppHeader`, `DataTable`, `SearchInput`, `PaginationControls`, and dev showcase interactions).
- Client components **never** import `src/db/*`, Drizzle schemas, or server-only secrets.

## 4. Provider Composition

`src/components/providers/app-providers.tsx` composes:
1. `ClerkProvider` (mounted only when `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is configured, preserving offline builds and local dev without external credentials).
2. `QueryClientProvider` (per-mount `createAppQueryClient()` with 30s staleTime and no unsafe mutation retries).
3. `TooltipProvider` and `Toaster` (Sonner).

## 5. API Client & Error Normalization

- `src/lib/api/client.ts`: Same-origin `fetch` wrapper (`credentials: "same-origin"`), JSON & `FormData` support, `AbortSignal` cancellation, and `Idempotency-Key` header support.
- `src/lib/api/errors.ts`: Maps backend `{ error: { code, message } }` envelopes and HTTP statuses (`400`, `401`, `403`, `404`, `409` / stale revision, `413`, `422`, `429` + `Retry-After`, `500`, `502/503/504`) into `ApiClientError`.

## 6. Query Caching & Tenant Isolation

- `src/lib/query/keys.ts` embeds `organizationId` and `professionalId` in all tenant-scoped keys (`queryKeys.org(orgId).professional(profId)...`).
- `clearIdentityScopedCache(queryClient)` wipes all cached data on sign-out or identity switch.

## 7. Authentication & Permission Utilities

- `src/lib/api/auth-contracts.ts` mirrors `GET /api/auth/me`, `GET /api/platform/me`, and `GET /api/verticals`.
- `src/lib/auth/client-permissions.ts` provides presentation-only `hasClientPermission`, `isFeatureEntitledClient`, and `hasPlatformRole`. Backend RBAC, membership checks, and PostgreSQL RLS remain the sole security boundary.

