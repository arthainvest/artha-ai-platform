import { getDb, type Database } from "@/db";
import {
  ConflictError,
  ForbiddenError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { requireActiveOrganizationMembership } from "@/modules/authorization/authorization.service";
import type { SafeUser } from "@/modules/identity/identity.schemas";
import {
  createOrganizationWithOwner,
  listActiveOrganizationsForUser,
  type OrganizationRecord,
} from "./organization.repository";
import {
  createOrganizationSchema,
  type CreateOrganizationInput,
  organizationIdSchema,
  type OrganizationWithRole,
  type SafeOrganization,
} from "./organization.schemas";

export function toSafeOrganization(org: OrganizationRecord): SafeOrganization {
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    status: org.status,
    createdAt: org.createdAt,
    updatedAt: org.updatedAt,
  };
}

function isSlugConflictError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const pgErr = error as { code?: string; constraint?: string };
  return (
    pgErr.code === "23505" &&
    (pgErr.constraint === "uq_organizations_slug" ||
      pgErr.constraint === undefined)
  );
}

/**
 * Creates an organization and assigns the authenticated user as its owner
 * in a single transaction. Never accepts an arbitrary owner user ID.
 */
export async function createOrganization(
  user: SafeUser,
  rawInput: unknown,
  db: Database = getDb()
): Promise<OrganizationWithRole> {
  const parsed = createOrganizationSchema.safeParse(rawInput);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new ValidationError(message);
  }

  const input: CreateOrganizationInput = parsed.data;

  try {
    const { organization, membership } = await createOrganizationWithOwner(db, {
      name: input.name,
      slug: input.slug,
      ownerUserId: user.id,
    });

    return {
      ...toSafeOrganization(organization),
      role: membership.role,
    };
  } catch (error) {
    if (isSlugConflictError(error)) {
      throw new ConflictError("An organization with this slug already exists");
    }
    throw error;
  }
}

/**
 * Lists only active organizations where the authenticated user holds an
 * active membership.
 */
export async function listUserOrganizations(
  user: SafeUser,
  db: Database = getDb()
): Promise<OrganizationWithRole[]> {
  const rows = await listActiveOrganizationsForUser(db, user.id);
  return rows.map(({ organization, membership }) => ({
    ...toSafeOrganization(organization),
    role: membership.role,
  }));
}

/**
 * Retrieves an organization only after verifying active membership.
 * Returns ForbiddenError for non-members without leaking whether the
 * organization UUID exists.
 */
export async function getOrganizationForUser(
  user: SafeUser,
  rawOrganizationId: string,
  db: Database = getDb()
): Promise<OrganizationWithRole> {
  const parsedId = organizationIdSchema.safeParse(rawOrganizationId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid organization ID format");
  }

  try {
    const context = await requireActiveOrganizationMembership(
      user.id,
      parsedId.data,
      db
    );
    return {
      ...toSafeOrganization(context.organization),
      role: context.role,
    };
  } catch (error) {
    if (error instanceof ForbiddenError) {
      throw error;
    }
    throw error;
  }
}

