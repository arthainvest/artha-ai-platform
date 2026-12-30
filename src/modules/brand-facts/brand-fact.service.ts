import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { approvedBrandFacts, brandFactVersions } from "@/db/schema/trust";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { computeBrandContentHash } from "@/modules/brand-passport/brand-passport.repository";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import {
  brandFactRejectSchema,
  brandFactReviewSchema,
  createBrandFactSchema,
  listBrandFactsQuerySchema,
  PROHIBITED_CLAIM_PATTERN,
  SENSITIVE_FACT_TYPES,
} from "./brand-fact.schemas";

export type BrandFactRecord = typeof approvedBrandFacts.$inferSelect;
export type BrandFactVersionRecord = typeof brandFactVersions.$inferSelect;

export async function createBrandFact(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createBrandFactSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  if (PROHIBITED_CLAIM_PATTERN.test(parsed.data.displayValue)) {
    throw new UnprocessableEntityError(
      "Unsupported performance or guaranteed-return claims are prohibited"
    );
  }

  const isSensitive = SENSITIVE_FACT_TYPES.has(parsed.data.factType);
  if (isSensitive && !parsed.data.evidenceReference) {
    throw new ValidationError(
      `Sensitive claim "${parsed.data.factType}" requires an evidenceReference`
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalById(tx, ctx.organization.id, profId);
    if (!prof || prof.status === "archived") {
      throw new NotFoundError("Professional not found");
    }
    assertCanManageProfessional(ctx, prof);

    const now = new Date();
    const [fact] = await tx
      .insert(approvedBrandFacts)
      .values({
        organizationId: ctx.organization.id,
        professionalId: prof.id,
        factType: parsed.data.factType,
        isSensitiveClaim: isSensitive,
        status: "draft",
        publicVisibility: parsed.data.publicVisibility,
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const contentHash = computeBrandContentHash({
      schemaVersion: 1,
      profileData: {
        factType: parsed.data.factType,
        displayValue: parsed.data.displayValue,
        structuredValue: parsed.data.structuredValue,
        evidenceReference: parsed.data.evidenceReference ?? null,
      },
      brandPreferences: {},
      communicationPreferences: {},
    });

    const [version] = await tx
      .insert(brandFactVersions)
      .values({
        organizationId: ctx.organization.id,
        factId: fact!.id,
        versionNumber: 1,
        revision: 1,
        status: "draft",
        structuredValue: parsed.data.structuredValue,
        displayValue: parsed.data.displayValue,
        evidenceReference: parsed.data.evidenceReference ?? null,
        source: parsed.data.source,
        effectiveFrom: parsed.data.effectiveFrom ?? now,
        effectiveTo: parsed.data.effectiveTo ?? null,
        contentHash,
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const [updatedFact] = await tx
      .update(approvedBrandFacts)
      .set({ currentDraftVersionId: version!.id, updatedAt: now })
      .where(eq(approvedBrandFacts.id, fact!.id))
      .returning();

    return { fact: updatedFact!, currentDraftVersion: version! };
  });
}

export async function listBrandFacts(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawQuery: unknown,
  db: Database = getDb()
): Promise<PaginatedResult<BrandFactRecord>> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = listBrandFactsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const whereClause = and(
    eq(approvedBrandFacts.organizationId, ctx.organization.id),
    eq(approvedBrandFacts.professionalId, profId)
  );
  const offset = (parsed.data.page - 1) * parsed.data.limit;
  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(approvedBrandFacts)
      .where(whereClause)
      .orderBy(desc(approvedBrandFacts.createdAt))
      .limit(parsed.data.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(approvedBrandFacts)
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

export async function submitBrandFactVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawFactId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const factId = z.string().uuid().parse(rawFactId);
  const parsed = z.object({ versionId: z.string().uuid() }).strict().safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError("Valid versionId is required");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [fact] = await tx
      .select()
      .from(approvedBrandFacts)
      .where(
        and(
          eq(approvedBrandFacts.organizationId, ctx.organization.id),
          eq(approvedBrandFacts.professionalId, profId),
          eq(approvedBrandFacts.id, factId)
        )
      )
      .for("update")
      .limit(1);
    if (!fact || fact.status === "withdrawn") {
      throw new NotFoundError("Brand fact not found or withdrawn");
    }

    const [version] = await tx
      .select()
      .from(brandFactVersions)
      .where(
        and(
          eq(brandFactVersions.factId, fact.id),
          eq(brandFactVersions.id, parsed.data.versionId)
        )
      )
      .for("update")
      .limit(1);
    if (!version || version.status !== "draft") {
      throw new UnprocessableEntityError("Only draft fact versions can be submitted");
    }

    const now = new Date();
    const [submitted] = await tx
      .update(brandFactVersions)
      .set({
        status: "submitted",
        submittedBy: ctx.user.id,
        submittedAt: now,
        updatedAt: now,
      })
      .where(eq(brandFactVersions.id, version.id))
      .returning();
    return submitted!;
  });
}

export async function approveBrandFactVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawFactId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const factId = z.string().uuid().parse(rawFactId);
  const parsed = brandFactReviewSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError("Valid versionId is required");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [fact] = await tx
      .select()
      .from(approvedBrandFacts)
      .where(
        and(
          eq(approvedBrandFacts.organizationId, ctx.organization.id),
          eq(approvedBrandFacts.professionalId, profId),
          eq(approvedBrandFacts.id, factId)
        )
      )
      .for("update")
      .limit(1);
    if (!fact || fact.status === "withdrawn") {
      throw new NotFoundError("Brand fact not found");
    }

    const [version] = await tx
      .select()
      .from(brandFactVersions)
      .where(
        and(
          eq(brandFactVersions.factId, fact.id),
          eq(brandFactVersions.id, parsed.data.versionId)
        )
      )
      .for("update")
      .limit(1);
    if (!version || version.status !== "submitted") {
      throw new UnprocessableEntityError("Only submitted fact versions can be approved");
    }

    if (fact.isSensitiveClaim && version.submittedBy === ctx.user.id) {
      throw new ForbiddenError(
        "Sensitive business claims cannot be self-approved by the submitter"
      );
    }

    const now = new Date();
    if (fact.approvedVersionId && fact.approvedVersionId !== version.id) {
      await tx
        .update(brandFactVersions)
        .set({ status: "superseded", updatedAt: now })
        .where(eq(brandFactVersions.id, fact.approvedVersionId));
    }

    const [approved] = await tx
      .update(brandFactVersions)
      .set({
        status: "approved",
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason ?? null,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(brandFactVersions.id, version.id))
      .returning();

    await tx
      .update(approvedBrandFacts)
      .set({
        approvedVersionId: approved!.id,
        currentDraftVersionId: null,
        status: "active",
        updatedAt: now,
      })
      .where(eq(approvedBrandFacts.id, fact.id));

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_fact_approved",
      resourceType: "brand_fact",
      resourceId: fact.id,
      metadata: { versionId: approved!.id, isSensitiveClaim: fact.isSensitiveClaim },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "brand_fact.approved",
      aggregateType: "brand_fact",
      aggregateId: fact.id,
      payload: { factId: fact.id, professionalId: profId, versionId: approved!.id },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return approved!;
  });
}

export async function rejectBrandFactVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawFactId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const factId = z.string().uuid().parse(rawFactId);
  const parsed = brandFactRejectSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError("Valid versionId and reason are required");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [version] = await tx
      .select()
      .from(brandFactVersions)
      .where(
        and(
          eq(brandFactVersions.organizationId, ctx.organization.id),
          eq(brandFactVersions.factId, factId),
          eq(brandFactVersions.id, parsed.data.versionId)
        )
      )
      .for("update")
      .limit(1);
    if (!version || version.status !== "submitted") {
      throw new UnprocessableEntityError("Only submitted fact versions can be rejected");
    }

    const now = new Date();
    const [rejected] = await tx
      .update(brandFactVersions)
      .set({
        status: "rejected",
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(brandFactVersions.id, version.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_fact_rejected",
      resourceType: "brand_fact",
      resourceId: factId,
      metadata: { versionId: rejected!.id, professionalId: profId },
    });

    return rejected!;
  });
}

export async function withdrawBrandFact(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawFactId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const factId = z.string().uuid().parse(rawFactId);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [fact] = await tx
      .select()
      .from(approvedBrandFacts)
      .where(
        and(
          eq(approvedBrandFacts.organizationId, ctx.organization.id),
          eq(approvedBrandFacts.professionalId, profId),
          eq(approvedBrandFacts.id, factId)
        )
      )
      .for("update")
      .limit(1);
    if (!fact) {
      throw new NotFoundError("Brand fact not found");
    }

    const now = new Date();
    const [withdrawn] = await tx
      .update(approvedBrandFacts)
      .set({ status: "withdrawn", withdrawnAt: now, updatedAt: now })
      .where(eq(approvedBrandFacts.id, fact.id))
      .returning();

    if (fact.approvedVersionId) {
      await tx
        .update(brandFactVersions)
        .set({ status: "withdrawn", updatedAt: now })
        .where(eq(brandFactVersions.id, fact.approvedVersionId));
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_fact_withdrawn",
      resourceType: "brand_fact",
      resourceId: fact.id,
      metadata: { professionalId: profId },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "brand_fact.withdrawn",
      aggregateType: "brand_fact",
      aggregateId: fact.id,
      payload: { factId: fact.id, professionalId: profId },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "professional.trust_context_changed",
      aggregateType: "professional",
      aggregateId: profId,
      payload: { professionalId: profId, reason: "brand_fact_withdrawn" },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return withdrawn!;
  });
}

