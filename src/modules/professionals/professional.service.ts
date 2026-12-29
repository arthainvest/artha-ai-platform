import { and, eq, ne } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { professionals } from "@/db/schema/brand-passport";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findOrganizationMembership } from "@/modules/organizations/organization.repository";
import { assertEnabledVertical } from "@/modules/verticals/vertical.registry";
import {
  findProfessionalById,
  findProfessionalByIdForUpdate,
  listProfessionalsPaginated,
  type ProfessionalRecord,
} from "./professional.repository";
import {
  archiveProfessionalSchema,
  createProfessionalSchema,
  listProfessionalsQuerySchema,
  professionalIdParamSchema,
  suspendProfessionalSchema,
  updateProfessionalSchema,
} from "./professional.schemas";
import { assertValidProfessionalTransition } from "./professional.transitions";

export interface SafeProfessionalDto {
  id: string;
  organizationId: string;
  userId: string | null;
  vertical: ProfessionalRecord["vertical"];
  displayName: string;
  professionalTitle: string | null;
  status: ProfessionalRecord["status"];
  onboardingStatus: ProfessionalRecord["onboardingStatus"];
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
}

export function toSafeProfessionalDto(
  row: ProfessionalRecord
): SafeProfessionalDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    vertical: row.vertical,
    displayName: row.displayName,
    professionalTitle: row.professionalTitle,
    status: row.status,
    onboardingStatus: row.onboardingStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}

/**
 * Enforces professional-level edit authorization: owners/admins/managers can
 * manage org professionals; agents can only update their own linked profile.
 */
export function assertCanManageProfessional(
  ctx: AuthorizedRequestContext,
  professional: ProfessionalRecord
): void {
  if (
    ctx.role === "owner" ||
    ctx.role === "admin" ||
    ctx.role === "manager"
  ) {
    return;
  }
  if (professional.userId && professional.userId === ctx.user.id) {
    return;
  }
  throw new ForbiddenError(
    "You are not authorized to modify this professional profile"
  );
}

export async function createProfessional(
  ctx: AuthorizedRequestContext,
  rawBody: unknown,
  db: Database = getDb()
): Promise<SafeProfessionalDto> {
  if (ctx.organization.status !== "active") {
    throw new ForbiddenError("Organization is not active");
  }

  const parsed = createProfessionalSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  assertEnabledVertical(parsed.data.vertical);

  const targetUserId =
    parsed.data.userId === undefined ? ctx.user.id : parsed.data.userId;

  if (targetUserId) {
    const membership = await findOrganizationMembership(
      db,
      ctx.organization.id,
      targetUserId
    );
    if (!membership || membership.status !== "active") {
      throw new ValidationError(
        "Linked user must have an active membership in this organization"
      );
    }
  }

  const created = await withTenantContext(db, ctx.organization.id, async (tx) => {
    if (targetUserId) {
      const existing = await tx
        .select({ id: professionals.id })
        .from(professionals)
        .where(
          and(
            eq(professionals.organizationId, ctx.organization.id),
            eq(professionals.userId, targetUserId),
            ne(professionals.status, "archived")
          )
        )
        .limit(1);
      if (existing[0]) {
        throw new ConflictError(
          "An active professional profile already exists for this user in the organization"
        );
      }
    }

    const now = new Date();
    const rows = await tx
      .insert(professionals)
      .values({
        organizationId: ctx.organization.id,
        userId: targetUserId ?? null,
        vertical: parsed.data.vertical,
        displayName: parsed.data.displayName,
        professionalTitle: parsed.data.professionalTitle ?? null,
        status: "draft",
        onboardingStatus: "not_started",
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const prof = rows[0]!;
    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "professional_created",
      resourceType: "professional",
      resourceId: prof.id,
      metadata: {
        vertical: prof.vertical,
        hasLinkedUser: Boolean(prof.userId),
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "professional.created",
      aggregateType: "professional",
      aggregateId: prof.id,
      payload: {
        professionalId: prof.id,
        vertical: prof.vertical,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return prof;
  });

  return toSafeProfessionalDto(created);
}

export async function listProfessionals(
  ctx: AuthorizedRequestContext,
  rawQuery: unknown,
  db: Database = getDb()
): Promise<PaginatedResult<SafeProfessionalDto>> {
  const parsed = listProfessionalsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const { items, total } = await listProfessionalsPaginated(
    db,
    ctx.organization.id,
    parsed.data
  );

  return {
    data: items.map(toSafeProfessionalDto),
    pagination: buildPaginationMeta(parsed.data.page, parsed.data.limit, total),
  };
}

export async function getProfessionalById(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  db: Database = getDb()
): Promise<SafeProfessionalDto> {
  const idParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }

  const row = await findProfessionalById(
    db,
    ctx.organization.id,
    idParsed.data
  );
  if (!row) {
    throw new NotFoundError("Professional not found");
  }
  return toSafeProfessionalDto(row);
}

export async function updateProfessional(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<SafeProfessionalDto> {
  const idParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = updateProfessionalSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const updated = await withTenantContext(db, ctx.organization.id, async (tx) => {
    const existing = await findProfessionalByIdForUpdate(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!existing) {
      throw new NotFoundError("Professional not found");
    }
    assertCanManageProfessional(ctx, existing);

    if (existing.status === "archived" || existing.status === "suspended") {
      throw new ValidationError(
        `Cannot update a ${existing.status} professional profile`
      );
    }

    const rows = await tx
      .update(professionals)
      .set({
        ...(parsed.data.displayName !== undefined
          ? { displayName: parsed.data.displayName }
          : {}),
        ...(parsed.data.professionalTitle !== undefined
          ? { professionalTitle: parsed.data.professionalTitle }
          : {}),
        updatedBy: ctx.user.id,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(professionals.organizationId, ctx.organization.id),
          eq(professionals.id, existing.id)
        )
      )
      .returning();

    const saved = rows[0]!;
    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "professional_updated",
      resourceType: "professional",
      resourceId: saved.id,
      metadata: { updatedFields: Object.keys(parsed.data) },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "professional.updated",
      aggregateType: "professional",
      aggregateId: saved.id,
      payload: {
        professionalId: saved.id,
        updatedFields: Object.keys(parsed.data),
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return saved;
  });

  return toSafeProfessionalDto(updated);
}

export async function suspendProfessional(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<SafeProfessionalDto> {
  const idParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = suspendProfessionalSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const updated = await withTenantContext(db, ctx.organization.id, async (tx) => {
    const existing = await findProfessionalByIdForUpdate(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!existing) {
      throw new NotFoundError("Professional not found");
    }
    assertValidProfessionalTransition(existing.status, "suspended");

    const now = new Date();
    const rows = await tx
      .update(professionals)
      .set({
        status: "suspended",
        updatedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(
        and(
          eq(professionals.organizationId, ctx.organization.id),
          eq(professionals.id, existing.id)
        )
      )
      .returning();

    const saved = rows[0]!;
    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "professional_suspended",
      resourceType: "professional",
      resourceId: saved.id,
      metadata: { reason: parsed.data.reason },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "professional.suspended",
      aggregateType: "professional",
      aggregateId: saved.id,
      payload: { professionalId: saved.id },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return saved;
  });

  return toSafeProfessionalDto(updated);
}

export async function archiveProfessional(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<SafeProfessionalDto> {
  const idParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = archiveProfessionalSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const updated = await withTenantContext(db, ctx.organization.id, async (tx) => {
    const existing = await findProfessionalByIdForUpdate(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!existing) {
      throw new NotFoundError("Professional not found");
    }
    assertValidProfessionalTransition(existing.status, "archived");

    const now = new Date();
    const rows = await tx
      .update(professionals)
      .set({
        status: "archived",
        archivedAt: now,
        updatedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(
        and(
          eq(professionals.organizationId, ctx.organization.id),
          eq(professionals.id, existing.id)
        )
      )
      .returning();

    const saved = rows[0]!;
    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "professional_archived",
      resourceType: "professional",
      resourceId: saved.id,
      metadata: {
        ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "professional.archived",
      aggregateType: "professional",
      aggregateId: saved.id,
      payload: { professionalId: saved.id },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return saved;
  });

  return toSafeProfessionalDto(updated);
}

