# Artha AI — Organizations & Multi-Tenant Access

## Ownership Model

Artha AI's PostgreSQL `organizations` and `organization_memberships` tables are the source of truth for tenancy and roles (not Clerk Organizations).

## Implemented Operations (`src/modules/organizations/`)

1. **Create Organization (`createOrganization` / `POST /api/organizations`):**
   - Validates `name` and `slug` with Zod (`createOrganizationSchema`).
   - Uses `db.transaction()` in `createOrganizationWithOwner()` to atomically create the organization and the creator's `owner` membership.
   - Derives `ownerUserId` strictly from the verified authenticated user (`user.id`).
   - Maps duplicate `slug` violations (`uq_organizations_slug`) to `409 ConflictError`.
2. **List Organizations (`listUserOrganizations` / `GET /api/organizations`):**
   - Returns only active organizations where the authenticated user holds an `active` membership.
3. **Retrieve Organization (`getOrganizationForUser` / `GET /api/organizations/[organizationId]`):**
   - Validates UUID format (`400` on malformed ID).
   - Verifies active membership via `requireActiveOrganizationMembership()` (`403` for non-members or suspended memberships).
4. **Membership Helpers (`organization.repository.ts`):**
   - `findUserMemberships`, `findOrganizationMembership`, `findOrganizationById`.

## Protected API Endpoints

- `GET /api/auth/me` — Returns safe profile fields (`SafeUser`) for the authenticated user.
- `GET /api/organizations` — Lists active organizations for the authenticated user.
- `POST /api/organizations` — Creates an organization and owner membership (`201`).
- `GET /api/organizations/[organizationId]` — Retrieves an organization after verifying active membership.

