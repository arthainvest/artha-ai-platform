import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { disclosures, disclosureVersions } from "@/db/schema/trust";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { computeBrandContentHash } from "@/modules/brand-passport/brand-passport.repository";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { getVerticalDefinition } from "@/modules/verticals/vertical.registry";
import type { VerticalIdentifier } from "@/modules/verticals/vertical.types";
import {
  createDisclosureSchema,
  disclosureRejectSchema,
  disclosureReviewSchema,
  listDisclosuresQuerySchema,
} from "./disclosure.schemas";

export type DisclosureRecord = typeof disclosures.$inferSelect;
export type DisclosureVersionRecord = typeof disclosureVersions.$inferSelect;

export async function createDisclosure(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createDisclosureSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalById(tx, ctx.organization.id, profId);
    if (!prof || prof.status === "archived") {
      throw new NotFoundError("Professional not found");
    }

    const now = new Date();
    const [disc] = await tx
      .insert(disclosures)
      .values({
        organizationId: ctx.organization.id,
        professionalId: prof.id,
        category: parsed.data.category,
        status: "draft",
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const contentHash = computeBrandContentHash({
      schemaVersion: 1,
      profileData: {
        title: parsed.data.title,
        disclosureText: parsed.data.disclosureText,
        language: parsed.data.language,
        applicableVertical: parsed.data.applicableVertical,
      },
      brandPreferences: {},
      communicationPreferences: {},
    });

    const [version] = await tx
      .insert(disclosureVersions)
      .values({
        organizationId: ctx.organization.id,
        disclosureId: disc!.id,
        versionNumber: 1,
        revision: 1,
        status: "draft",
        title: parsed.data.title,
        disclosureText: parsed.data.disclosureText,
        language: parsed.data.language,
        applicableVertical: parsed.data.applicableVertical,
        contentCategory: parsed.data.contentCategory ?? null,
        applicableChannel: parsed.data.applicableChannel ?? null,
        effectiveFrom: parsed.data.effectiveFrom ?? now,
        effectiveTo: parsed.data.effectiveTo ?? null,
        contentHash,
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const [updatedDisc] = await tx
      .update(disclosures)
      .set({ currentDraftVersionId: version!.id, updatedAt: now })
      .where(eq(disclosures.id, disc!.id))
      .returning();

    return { disclosure: updatedDisc!, currentDraftVersion: version! };
  });
}

export async function listDisclosures(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawQuery: unknown,
  db: Database = getDb()
): Promise<PaginatedResult<DisclosureRecord>> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = listDisclosuresQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const whereClause = and(
    eq(disclosures.organizationId, ctx.organization.id),
    eq(disclosures.professionalId, profId)
  );
  const offset = (parsed.data.page - 1) * parsed.data.limit;
  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(disclosures)
      .where(whereClause)
      .orderBy(desc(disclosures.createdAt))
      .limit(parsed.data.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(disclosures)
      .where(whereClause),
  ]);

  return {
    data: items,
    pagination: buildPaginationMeta(
      parsed.data.page,
      parsed.data.limit,
      countRows[0]?.count ?? 0
    ),
  };
}

export async function submitDisclosureVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawDisclosureId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const discId = z.string().uuid().parse(rawDisclosureId);
  const parsed = z.object({ versionId: z.string().uuid() }).strict().safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError("Valid versionId is required");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [disc] = await tx
      .select()
      .from(disclosures)
      .where(
        and(
          eq(disclosures.organizationId, ctx.organization.id),
          eq(disclosures.professionalId, profId),
          eq(disclosures.id, discId)
        )
      )
      .for("update")
      .limit(1);
    if (!disc || disc.status === "withdrawn") {
      throw new NotFoundError("Disclosure not found or withdrawn");
    }

    const [version] = await tx
      .select()
      .from(disclosureVersions)
      .where(
        and(
          eq(disclosureVersions.disclosureId, disc.id),
          eq(disclosureVersions.id, parsed.data.versionId)
        )
      )
      .for("update")
      .limit(1);
    if (!version || version.status !== "draft") {
      throw new UnprocessableEntityError("Only draft disclosure versions can be submitted");
    }

    const now = new Date();
    const [submitted] = await tx
      .update(disclosureVersions)
      .set({
        status: "submitted",
        submittedBy: ctx.user.id,
        submittedAt: now,
        updatedAt: now,
      })
      .where(eq(disclosureVersions.id, version.id))
      .returning();
    return submitted!;
  });
}

export async function approveDisclosureVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawDisclosureId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const discId = z.string().uuid().parse(rawDisclosureId);
  const parsed = disclosureReviewSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [disc] = await tx
      .select()
      .from(disclosures)
      .where(
        and(
          eq(disclosures.organizationId, ctx.organization.id),
          eq(disclosures.professionalId, profId),
          eq(disclosures.id, discId)
        )
      )
      .for("update")
      .limit(1);
    if (!disc || disc.status === "withdrawn") {
      throw new NotFoundError("Disclosure not found");
    }

    const [version] = await tx
      .select()
      .from(disclosureVersions)
      .where(
        and(
          eq(disclosureVersions.disclosureId, disc.id),
          eq(disclosureVersions.id, parsed.data.versionId)
        )
      )
      .for("update")
      .limit(1);
    if (!version || version.status !== "submitted") {
      throw new UnprocessableEntityError("Only submitted disclosure versions can be approved");
    }

    const now = new Date();
    const hadPriorApproved = Boolean(
      disc.approvedVersionId && disc.approvedVersionId !== version.id
    );
    if (hadPriorApproved) {
      await tx
        .update(disclosureVersions)
        .set({ status: "superseded", updatedAt: now })
        .where(eq(disclosureVersions.id, disc.approvedVersionId!));
    }

    const [approved] = await tx
      .update(disclosureVersions)
      .set({
        status: "approved",
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason ?? null,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(disclosureVersions.id, version.id))
      .returning();

    await tx
      .update(disclosures)
      .set({
        approvedVersionId: approved!.id,
        currentDraftVersionId: null,
        status: "active",
        updatedAt: now,
      })
      .where(eq(disclosures.id, disc.id));

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "disclosure_approved",
      resourceType: "disclosure",
      resourceId: disc.id,
      metadata: { versionId: approved!.id, supersededPrevious: hadPriorApproved },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: hadPriorApproved ? "disclosure.superseded" : "disclosure.approved",
      aggregateType: "disclosure",
      aggregateId: disc.id,
      payload: {
        disclosureId: disc.id,
        professionalId: profId,
        versionId: approved!.id,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return approved!;
  });
}

export async function rejectDisclosureVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawDisclosureId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const discId = z.string().uuid().parse(rawDisclosureId);
  const parsed = disclosureRejectSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError("Valid versionId and reason are required");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [version] = await tx
      .select()
      .from(disclosureVersions)
      .where(
        and(
          eq(disclosureVersions.organizationId, ctx.organization.id),
          eq(disclosureVersions.disclosureId, discId),
          eq(disclosureVersions.id, parsed.data.versionId)
        )
      )
      .for("update")
      .limit(1);
    if (!version || version.status !== "submitted") {
      throw new UnprocessableEntityError("Only submitted versions can be rejected");
    }

    const now = new Date();
    const [rejected] = await tx
      .update(disclosureVersions)
      .set({
        status: "rejected",
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(disclosureVersions.id, version.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "disclosure_rejected",
      resourceType: "disclosure",
      resourceId: discId,
      metadata: { versionId: rejected!.id, professionalId: profId },
    });

    return rejected!;
  });
}

export async function withdrawDisclosure(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawDisclosureId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const discId = z.string().uuid().parse(rawDisclosureId);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [disc] = await tx
      .select()
      .from(disclosures)
      .where(
        and(
          eq(disclosures.organizationId, ctx.organization.id),
          eq(disclosures.professionalId, profId),
          eq(disclosures.id, discId)
        )
      )
      .for("update")
      .limit(1);
    if (!disc) {
      throw new NotFoundError("Disclosure not found");
    }

    const now = new Date();
    const [withdrawn] = await tx
      .update(disclosures)
      .set({ status: "withdrawn", withdrawnAt: now, updatedAt: now })
      .where(eq(disclosures.id, disc.id))
      .returning();

    if (disc.approvedVersionId) {
      await tx
        .update(disclosureVersions)
        .set({ status: "withdrawn", updatedAt: now })
        .where(eq(disclosureVersions.id, disc.approvedVersionId));
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "disclosure_withdrawn",
      resourceType: "disclosure",
      resourceId: disc.id,
      metadata: { professionalId: profId },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "disclosure.withdrawn",
      aggregateType: "disclosure",
      aggregateId: disc.id,
      payload: { disclosureId: disc.id, professionalId: profId },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return withdrawn!;
  });
}

export interface ResolvedDisclosuresResult {
  applicableDisclosures: DisclosureVersionRecord[];
  missingConfiguredRequirements: string[];
  ready: boolean;
}

/**
 * Reusable internal disclosure resolver for R3 Trust Pages, R4 AI Brand Twin,
 * and R5 Compliance Preflight. Never invents fallback disclosures.
 */
export async function resolveApplicableDisclosures(
  input: {
    organizationId: string;
    professionalId: string;
    vertical: VerticalIdentifier;
    language?: string;
    contentCategory?: string;
    channel?: string;
    now?: Date;
  },
  db: Database = getDb()
): Promise<ResolvedDisclosuresResult> {
  const now = input.now ?? new Date();
  const activeDisclosures = await db
    .select()
    .from(disclosures)
    .where(
      and(
        eq(disclosures.organizationId, input.organizationId),
        eq(disclosures.professionalId, input.professionalId),
        eq(disclosures.status, "active")
      )
    );

  const versionIds = activeDisclosures
    .map((d) => d.approvedVersionId)
    .filter((id): id is string => Boolean(id));

  let versions: DisclosureVersionRecord[] = [];
  if (versionIds.length > 0) {
    versions = await db
      .select()
      .from(disclosureVersions)
      .where(
        and(
          eq(disclosureVersions.organizationId, input.organizationId),
          inArray(disclosureVersions.id, versionIds),
          eq(disclosureVersions.status, "approved")
        )
      );
  }

  const applicable = versions.filter((v) => {
    if (v.applicableVertical !== input.vertical) return false;
    if (input.language && v.language !== input.language) return false;
    if (v.contentCategory && input.contentCategory && v.contentCategory !== input.contentCategory) {
      return false;
    }
    if (v.applicableChannel && input.channel && v.applicableChannel !== input.channel) {
      return false;
    }
    if (v.effectiveFrom.getTime() > now.getTime()) return false;
    if (v.effectiveTo && v.effectiveTo.getTime() <= now.getTime()) return false;
    return true;
  });

  const verticalDef = getVerticalDefinition(input.vertical);
  const missingConfiguredRequirements =
    applicable.length === 0
      ? [...verticalDef.disclosureConfigurationRefs]
      : [];

  return {
    applicableDisclosures: applicable,
    missingConfiguredRequirements,
    ready: missingConfiguredRequirements.length === 0,
  };
}

