import { getDb, type Database } from "@/db";
import {
  getCurrentApplicationUser,
  requireCurrentApplicationUser,
} from "@/lib/auth/current-user";
import type { SafeUser } from "@/modules/identity/identity.schemas";
import {
  findOrganizationById,
  findOrganizationMembership,
  type MembershipRecord,
  type OrganizationRecord,
} from "@/modules/organizations/organization.repository";
import { organizationIdSchema } from "@/modules/organizations/organization.schemas";
import {
  ForbiddenError,
  ValidationError,
} from "./authorization.errors";
import type { Permission } from "./permissions";
import { hasPermission, type Role } from "./roles";

export interface OrganizationAccessContext {
  organization: OrganizationRecord;
  membership: MembershipRecord;
  role: Role;
}

export interface AuthorizedRequestContext extends OrganizationAccessContext {
  user: SafeUser;
}

export async function getAuthenticatedUser(
  db: Database = getDb()
): Promise<SafeUser | null> {
  return getCurrentApplicationUser(db);
}

export async function requireAuthenticatedUser(
  db: Database = getDb()
): Promise<SafeUser> {
  return requireCurrentApplicationUser(db);
}

export async function getOrganizationMembership(
  userId: string,
  organizationId: string,
  db: Database = getDb()
): Promise<MembershipRecord | null> {
  return findOrganizationMembership(db, organizationId, userId);
}

/**
 * Verifies that a user has an active membership in an active organization.
 * Throws ForbiddenError for non-members, suspended/invited memberships, or
 * non-existent/inactive organizations to prevent existence leakage.
 */
export async function requireActiveOrganizationMembership(
  userId: string,
  organizationId: string,
  db: Database = getDb()
): Promise<OrganizationAccessContext> {
  const parsedId = organizationIdSchema.safeParse(organizationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid organization ID format");
  }

  const membership = await findOrganizationMembership(
    db,
    parsedId.data,
    userId
  );

  if (!membership || membership.status !== "active") {
    throw new ForbiddenError("You do not have access to this organization");
  }

  const organization = await findOrganizationById(db, parsedId.data);
  if (!organization || organization.status !== "active") {
    throw new ForbiddenError("You do not have access to this organization");
  }

  return {
    organization,
    membership,
    role: membership.role,
  };
}

export async function requireOrganizationRole(
  userId: string,
  organizationId: string,
  allowedRoles: readonly Role[],
  db: Database = getDb()
): Promise<OrganizationAccessContext> {
  const context = await requireActiveOrganizationMembership(
    userId,
    organizationId,
    db
  );

  if (!allowedRoles.includes(context.role)) {
    throw new ForbiddenError(
      "Your role does not permit access to this resource"
    );
  }

  return context;
}

export async function requireOrganizationPermission(
  userId: string,
  organizationId: string,
  permission: Permission,
  db: Database = getDb()
): Promise<OrganizationAccessContext> {
  const context = await requireActiveOrganizationMembership(
    userId,
    organizationId,
    db
  );

  if (!hasPermission(context.role, permission)) {
    throw new ForbiddenError(
      `Missing required permission: ${permission}`
    );
  }

  return context;
}

export async function verifyOrganizationAccess(
  userId: string,
  organizationId: string,
  db: Database = getDb()
): Promise<boolean> {
  await requireActiveOrganizationMembership(userId, organizationId, db);
  return true;
}

/**
 * Full server-side authorization helper for organization-scoped route handlers.
 */
export async function authorizeOrganizationRequest(
  organizationId: string,
  requiredPermission?: Permission,
  db: Database = getDb()
): Promise<AuthorizedRequestContext> {
  const user = await requireAuthenticatedUser(db);

  const access = requiredPermission
    ? await requireOrganizationPermission(
        user.id,
        organizationId,
        requiredPermission,
        db
      )
    : await requireActiveOrganizationMembership(user.id, organizationId, db);

  return {
    user,
    ...access,
  };
}

