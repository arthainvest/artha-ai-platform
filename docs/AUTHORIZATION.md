# Artha AI — Authorization & RBAC

## Roles

Defined in `organization_memberships.role` (`membershipRoleEnum`):

- `owner`
- `admin`
- `manager`
- `agent`
- `viewer`

## Role-Permission Matrix

Defined centrally in `src/modules/authorization/permissions.ts` and `src/modules/authorization/roles.ts`:

| Permission | owner | admin | manager | agent | viewer |
| --- | :---: | :---: | :---: | :---: | :---: |
| `organization:read` | Y | Y | Y | Y | Y |
| `organization:update` | Y | Y | - | - | - |
| `organization:delete` | Y | - | - | - | - |
| `organization:members:read` | Y | Y | Y | - | - |
| `organization:members:manage` | Y | Y | - | - | - |
| `users:read` | Y | Y | Y | - | - |
| `users:manage` | Y | - | - | - | - |
| `contacts:read` | Y | Y | Y | Y | Y |
| `contacts:create` | Y | Y | Y | Y | - |
| `contacts:update` | Y | Y | Y | Y | - |
| `contacts:delete` | Y | Y | - | - | - |
| `leads:read` | Y | Y | Y | Y | Y |
| `leads:create` | Y | Y | Y | Y | - |
| `leads:update` | Y | Y | Y | Y | - |
| `leads:delete` | Y | Y | - | - | - |
| `conversations:read` | Y | Y | Y | Y | Y |
| `conversations:manage` | Y | Y | Y | Y | - |
| `conversations:assign` | Y | Y | Y | - | - |
| `ai_agents:read` | Y | Y | Y | Y | Y |
| `ai_agents:manage` | Y | Y | - | - | - |
| `knowledge:read` | Y | Y | Y | Y | Y |
| `knowledge:manage` | Y | Y | Y | - | - |
| `knowledge:approve` | Y | Y | Y | - | - |
| `automations:read` | Y | Y | Y | - | - |
| `automations:manage` | Y | Y | - | - | - |
| `tasks:read` | Y | Y | Y | Y | Y |
| `tasks:create` | Y | Y | Y | Y | - |
| `tasks:update` | Y | Y | Y | Y | - |
| `tasks:assign` | Y | Y | Y | - | - |
| `audit_logs:read` | Y | Y | - | - | - |

## Organization-Scoped Authorization Services

`src/modules/authorization/authorization.service.ts` provides:

- `requireAuthenticatedUser()` / `getAuthenticatedUser()`
- `getOrganizationMembership(userId, organizationId)`
- `requireActiveOrganizationMembership(userId, organizationId)`
- `requireOrganizationRole(userId, organizationId, allowedRoles)`
- `requireOrganizationPermission(userId, organizationId, permission)`
- `verifyOrganizationAccess(userId, organizationId)`
- `authorizeOrganizationRequest(organizationId, requiredPermission?)`

## Security Rules

- Client-supplied user IDs, emails, roles, and membership claims are never trusted.
- Suspended/invited memberships and inactive organizations are rejected with `403 ForbiddenError`.
- Non-members receive `403 ForbiddenError` whether or not the target organization UUID exists, preventing cross-tenant existence leakage.

