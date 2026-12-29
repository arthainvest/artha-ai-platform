import { membershipRoleEnum } from "@/db/schema/enums";
import { isValidPermission, PERMISSIONS, type Permission } from "./permissions";

export type Role = (typeof membershipRoleEnum.enumValues)[number];

export const ROLES: readonly Role[] = membershipRoleEnum.enumValues;

const ROLE_SET: ReadonlySet<string> = new Set(ROLES);

export function isValidRole(value: string): value is Role {
  return ROLE_SET.has(value);
}

/**
 * Least-privilege role-to-permission matrix.
 * Owner-only controls (e.g. organization:delete, users:manage) are kept
 * distinct from admin and manager permissions.
 */
export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> =
  {
    owner: PERMISSIONS,

    admin: [
      "organization:read",
      "organization:update",
      "organization:members:read",
      "organization:members:manage",
      "users:read",
      "contacts:read",
      "contacts:create",
      "contacts:update",
      "contacts:delete",
      "leads:read",
      "leads:create",
      "leads:update",
      "leads:delete",
      "conversations:read",
      "conversations:manage",
      "conversations:assign",
      "ai_agents:read",
      "ai_agents:manage",
      "knowledge:read",
      "knowledge:manage",
      "knowledge:approve",
      "automations:read",
      "automations:manage",
      "automations:execute",
      "tasks:read",
      "tasks:create",
      "tasks:update",
      "tasks:assign",
      "tasks:complete",
      "tasks:cancel",
      "notifications:read",
      "notifications:manage_own",
      "consent:read",
      "consent:manage",
      "communications:read",
      "communications:manage",
      "professionals:read",
      "professionals:create",
      "professionals:update",
      "professionals:archive",
      "brand_passport:read",
      "brand_passport:create",
      "brand_passport:update",
      "brand_passport:submit",
      "brand_passport:review",
      "brand_passport:approve",
      "brand_passport:read_history",
      "audit_logs:read",
    ],

    manager: [
      "organization:read",
      "organization:members:read",
      "users:read",
      "contacts:read",
      "contacts:create",
      "contacts:update",
      "leads:read",
      "leads:create",
      "leads:update",
      "conversations:read",
      "conversations:manage",
      "conversations:assign",
      "ai_agents:read",
      "knowledge:read",
      "knowledge:manage",
      "knowledge:approve",
      "automations:read",
      "automations:execute",
      "tasks:read",
      "tasks:create",
      "tasks:update",
      "tasks:assign",
      "tasks:complete",
      "tasks:cancel",
      "notifications:read",
      "notifications:manage_own",
      "consent:read",
      "consent:manage",
      "communications:read",
      "professionals:read",
      "professionals:create",
      "professionals:update",
      "brand_passport:read",
      "brand_passport:create",
      "brand_passport:update",
      "brand_passport:submit",
      "brand_passport:review",
      "brand_passport:approve",
      "brand_passport:read_history",
    ],

    agent: [
      "organization:read",
      "contacts:read",
      "contacts:create",
      "contacts:update",
      "leads:read",
      "leads:create",
      "leads:update",
      "conversations:read",
      "conversations:manage",
      "ai_agents:read",
      "knowledge:read",
      "tasks:read",
      "tasks:create",
      "tasks:update",
      "tasks:complete",
      "tasks:cancel",
      "notifications:read",
      "notifications:manage_own",
      "consent:read",
      "consent:manage",
      "professionals:read",
      "brand_passport:read",
      "brand_passport:create",
      "brand_passport:update",
      "brand_passport:submit",
      "brand_passport:read_history",
    ],

    viewer: [
      "organization:read",
      "contacts:read",
      "leads:read",
      "conversations:read",
      "ai_agents:read",
      "knowledge:read",
      "tasks:read",
      "notifications:read",
      "notifications:manage_own",
      "consent:read",
      "professionals:read",
      "brand_passport:read",
    ],
  };

const ROLE_PERMISSION_SETS: Readonly<Record<Role, ReadonlySet<Permission>>> = {
  owner: new Set(ROLE_PERMISSIONS.owner),
  admin: new Set(ROLE_PERMISSIONS.admin),
  manager: new Set(ROLE_PERMISSIONS.manager),
  agent: new Set(ROLE_PERMISSIONS.agent),
  viewer: new Set(ROLE_PERMISSIONS.viewer),
};

export function hasPermission(role: Role, permission: string): boolean {
  if (!isValidRole(role) || !isValidPermission(permission)) {
    return false;
  }
  return ROLE_PERMISSION_SETS[role].has(permission);
}

export function getRolePermissions(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

