import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { organizationMemberships, organizations, users } from "@/db/schema";
import { membershipRoleEnum, membershipStatusEnum } from "@/db/schema/enums";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";

export const updateOrganizationSettingsSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    settings: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()
  .refine(
    (d) => d.name !== undefined || d.settings !== undefined,
    "At least one updatable field must be provided"
  );

export const updateMemberSchema = z
  .object({
    role: z.enum(membershipRoleEnum.enumValues).optional(),
    status: z.enum(membershipStatusEnum.enumValues).optional(),
  })
  .strict()
  .refine(
    (d) => d.role !== undefined || d.status !== undefined,
    "role or status must be provided"
  );

export async function updateOrganizationSettings(
  ctx: AuthorizedRequestContext,
  rawBody: unknown,
  db: Database = getDb()
) {
  const parsed = updateOrganizationSettingsSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return db.transaction(async (tx) => {
    const now = new Date();
    const [updated] = await tx
      .update(organizations)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.settings !== undefined
          ? { settings: parsed.data.settings }
          : {}),
        updatedAt: now,
      })
      .where(eq(organizations.id, ctx.organization.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "automation_rule_updated",
      resourceType: "contact",
      resourceId: ctx.organization.id,
      metadata: {
        entity: "organization_settings",
        updatedFields: Object.keys(parsed.data),
      },
    });

    return updated!;
  });
}

export async function listOrganizationMembers(
  ctx: AuthorizedRequestContext,
  db: Database = getDb()
) {
  return db
    .select({
      id: organizationMemberships.id,
      organizationId: organizationMemberships.organizationId,
      userId: organizationMemberships.userId,
      role: organizationMemberships.role,
      status: organizationMemberships.status,
      createdAt: organizationMemberships.createdAt,
      userEmail: users.email,
      userFullName: users.fullName,
    })
    .from(organizationMemberships)
    .innerJoin(users, eq(users.id, organizationMemberships.userId))
    .where(eq(organizationMemberships.organizationId, ctx.organization.id))
    .orderBy(asc(organizationMemberships.createdAt));
}

/**
 * Updates a member's role or status while preventing unauthorized owner
 * privilege escalation and protecting the last active owner.
 */
export async function updateOrganizationMember(
  ctx: AuthorizedRequestContext,
  membershipId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const idParsed = z.string().uuid().safeParse(membershipId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid membership ID");
  }
  const parsed = updateMemberSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.organizationId, ctx.organization.id),
          eq(organizationMemberships.id, idParsed.data)
        )
      )
      .for("update")
      .limit(1);

    const target = rows[0];
    if (!target) {
      throw new NotFoundError("Membership not found");
    }

    if (
      (parsed.data.role === "owner" || target.role === "owner") &&
      ctx.role !== "owner"
    ) {
      throw new ForbiddenError(
        "Only an organization owner can assign or modify owner memberships"
      );
    }

    const demotingOrSuspendingOwner =
      target.role === "owner" &&
      target.status === "active" &&
      ((parsed.data.role !== undefined && parsed.data.role !== "owner") ||
        (parsed.data.status !== undefined && parsed.data.status !== "active"));

    if (demotingOrSuspendingOwner) {
      const ownerCountRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.organizationId, ctx.organization.id),
            eq(organizationMemberships.role, "owner"),
            eq(organizationMemberships.status, "active")
          )
        );
      if ((ownerCountRows[0]?.count ?? 0) <= 1) {
        throw new ConflictError(
          "Cannot demote or suspend the last active organization owner"
        );
      }
    }

    const [updated] = await tx
      .update(organizationMemberships)
      .set({
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        ...(parsed.data.status !== undefined
          ? { status: parsed.data.status }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(organizationMemberships.id, target.id))
      .returning();

    return updated!;
  });
}

export async function removeOrganizationMember(
  ctx: AuthorizedRequestContext,
  membershipId: string,
  db: Database = getDb()
): Promise<void> {
  const idParsed = z.string().uuid().safeParse(membershipId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid membership ID");
  }

  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.organizationId, ctx.organization.id),
          eq(organizationMemberships.id, idParsed.data)
        )
      )
      .for("update")
      .limit(1);

    const target = rows[0];
    if (!target) {
      throw new NotFoundError("Membership not found");
    }

    if (target.role === "owner" && ctx.role !== "owner") {
      throw new ForbiddenError(
        "Only an organization owner can remove an owner membership"
      );
    }

    if (target.role === "owner" && target.status === "active") {
      const ownerCountRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.organizationId, ctx.organization.id),
            eq(organizationMemberships.role, "owner"),
            eq(organizationMemberships.status, "active")
          )
        );
      if ((ownerCountRows[0]?.count ?? 0) <= 1) {
        throw new ConflictError(
          "Cannot remove the last active organization owner"
        );
      }
    }

    await tx
      .delete(organizationMemberships)
      .where(eq(organizationMemberships.id, target.id));
  });
}

