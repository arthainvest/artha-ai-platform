# Frontend Development Guide

## Local Commands (WSL / Ubuntu)

```bash
pnpm dev        # Start Next.js dev server (enables /dev/ui)
pnpm lint       # Run ESLint
pnpm typecheck  # Run TypeScript strict check
pnpm test       # Run Vitest unit & API tests
pnpm build      # Offline-safe production build
pnpm db:check   # Validate Drizzle schema/migrations
```

## Development Preview Routes

- **Component Showcase:** `http://localhost:3000/dev/ui`
- **Workspace & Platform Shell Preview:** `http://localhost:3000/dev/ui/workspace`

Both routes are strictly gated by `NODE_ENV === "development"` (`src/app/dev/ui/layout.tsx` calls `notFound()` in production) and use fictional data from `src/db/fixtures/r10-synthetic-fixtures.ts` via `src/lib/dev/fixtures.ts`.

## Adding New Modules (F1–F10)

1. Mark the corresponding item in `src/config/navigation.ts` as `implemented: true` only when its route exists.
2. Wrap pages in `WorkspaceShell` (or `PlatformShell` for F10) with explicit `BreadcrumbItem[]`.
3. Use `apiClient` (`src/lib/api/client.ts`) and tenant-scoped `queryKeys` (`src/lib/query/keys.ts`).
4. Never bypass backend authorization or fall back to synthetic fixtures in production.

