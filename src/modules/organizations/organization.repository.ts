import { and, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { organizationMemberships, organizations } from "@/db/schema";
import type { Role } from "@/modules/authorization/roles";

export type OrganizationRecord = typeof organizations.$inferSelect;
export type MembershipRecord = typeof organizationMemberships.$inferSelect;

export interface OrganizationMembershipSummary {
  organization: OrganizationRecord;
  membership: MembershipRecord;
}

/**
 * Atomically creates an organization and assigns the creator as its owner
 * within a single database transaction.
 */
export async function createOrganizationWithOwner(
  db: Database,
  input: { name: string; slug: string; ownerUserId: string }
): Promise<OrganizationMembershipSummary> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const orgRows = await tx
      .insert(organizations)
      .values({
        name: input.name,
        slug: input.slug,
        status: "active",
        settings: {},
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const organization = orgRows[0];
    if (!organization) {
      throw new Error("Failed to create organization");
    }

    const membershipRows = await tx
      .insert(organizationMemberships)
      .values({
        organizationId: organization.id,
        userId: input.ownerUserId,
        role: "owner" satisfies Role,
        status: "active",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const membership = membershipRows[0];
    if (!membership) {
      throw new Error("Failed to create owner membership");
    }

    return { organization, membership };
  });
}

export async function listActiveOrganizationsForUser(
  db: Database,
  userId: string
): Promise<OrganizationMembershipSummary[]> {
  const rows = await db
    .select({
      organization: organizations,
      membership: organizationMemberships,
    })
    .from(organizationMemberships)
    .innerJoin(
      organizations,
      eq(organizationMemberships.organizationId, organizations.id)
    )
    .where(
      and(
        eq(organizationMemberships.userId, userId),
        eq(organizationMemberships.status, "active"),
        eq(organizations.status, "active")
      )
    );

  return rows;
}

export async function findUserMemberships(
  db: Database,
  userId: string
): Promise<MembershipRecord[]> {
  return db
    .select()
    .from(organizationMemberships)
    .where(eq(organizationMemberships.userId, userId));
}

export async function findOrganizationMembership(
  db: Database,
  organizationId: string,
  userId: string
): Promise<MembershipRecord | null> {
  const rows = await db
    .select()
    .from(organizationMemberships)
    .where(
      and(
        eq(organizationMemberships.organizationId, organizationId),
        eq(organizationMemberships.userId, userId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function findOrganizationById(
  db: Database,
  organizationId: string
): Promise<OrganizationRecord | null> {
  const rows = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);

  return rows[0] ?? null;
}

