import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { testimonials } from "@/db/schema/trust";
import { buildPaginationMeta, paginationQuerySchema } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";

export type TestimonialRecord = typeof testimonials.$inferSelect;

export const createTestimonialSchema = z
  .object({
    testimonialText: z.string().trim().min(10).max(1500),
    displayAttribution: z.string().trim().min(2).max(120),
    source: z.string().trim().min(2).max(120),
    consentEvidenceRef: z.string().trim().min(2).max(300),
  })
  .strict();

export const approveTestimonialSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
    enablePublicVisibility: z.boolean().default(false),
  })
  .strict()
  .default({ enablePublicVisibility: false });

export async function createTestimonial(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createTestimonialSchema.safeParse(rawBody);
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
    assertCanManageProfessional(ctx, prof);

    const now = new Date();
    const [created] = await tx
      .insert(testimonials)
      .values({
        organizationId: ctx.organization.id,
        professionalId: prof.id,
        testimonialText: parsed.data.testimonialText,
        displayAttribution: parsed.data.displayAttribution,
        source: parsed.data.source,
        consentEvidenceRef: parsed.data.consentEvidenceRef,
        status: "draft",
        publicVisibility: false,
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return created!;
  });
}

export async function listTestimonials(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = paginationQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const whereClause = and(
    eq(testimonials.organizationId, ctx.organization.id),
    eq(testimonials.professionalId, profId)
  );
  const offset = (parsed.data.page - 1) * parsed.data.limit;
  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(testimonials)
      .where(whereClause)
      .orderBy(desc(testimonials.createdAt))
      .limit(parsed.data.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(testimonials)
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

export async function submitTestimonial(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawTestimonialId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const id = z.string().uuid().parse(rawTestimonialId);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [item] = await tx
      .select()
      .from(testimonials)
      .where(
        and(
          eq(testimonials.organizationId, ctx.organization.id),
          eq(testimonials.professionalId, profId),
          eq(testimonials.id, id)
        )
      )
      .for("update")
      .limit(1);
    if (!item || item.status !== "draft") {
      throw new UnprocessableEntityError("Only draft testimonials can be submitted");
    }

    const now = new Date();
    const [submitted] = await tx
      .update(testimonials)
      .set({
        status: "submitted",
        submittedBy: ctx.user.id,
        submittedAt: now,
        updatedAt: now,
      })
      .where(eq(testimonials.id, item.id))
      .returning();
    return submitted!;
  });
}

export async function approveTestimonial(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawTestimonialId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const id = z.string().uuid().parse(rawTestimonialId);
  const parsed = approveTestimonialSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [item] = await tx
      .select()
      .from(testimonials)
      .where(
        and(
          eq(testimonials.organizationId, ctx.organization.id),
          eq(testimonials.professionalId, profId),
          eq(testimonials.id, id)
        )
      )
      .for("update")
      .limit(1);
    if (!item || item.status !== "submitted") {
      throw new UnprocessableEntityError("Only submitted testimonials can be approved");
    }
    if (item.submittedBy === ctx.user.id) {
      throw new ForbiddenError("Submitters cannot approve their own testimonial");
    }

    const now = new Date();
    const [approved] = await tx
      .update(testimonials)
      .set({
        status: "approved",
        publicVisibility: parsed.data.enablePublicVisibility,
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason ?? null,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(testimonials.id, item.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "testimonial_approved",
      resourceType: "testimonial",
      resourceId: item.id,
      metadata: { publicVisibility: approved!.publicVisibility },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "testimonial.approved",
      aggregateType: "testimonial",
      aggregateId: item.id,
      payload: { testimonialId: item.id, professionalId: profId },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return approved!;
  });
}

export async function rejectTestimonial(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawTestimonialId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const id = z.string().uuid().parse(rawTestimonialId);
  const parsed = z
    .object({ reason: z.string().trim().min(3).max(500) })
    .strict()
    .safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError("Rejection reason is required");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [item] = await tx
      .select()
      .from(testimonials)
      .where(
        and(
          eq(testimonials.organizationId, ctx.organization.id),
          eq(testimonials.professionalId, profId),
          eq(testimonials.id, id)
        )
      )
      .for("update")
      .limit(1);
    if (!item || item.status !== "submitted") {
      throw new UnprocessableEntityError("Only submitted testimonials can be rejected");
    }

    const now = new Date();
    const [rejected] = await tx
      .update(testimonials)
      .set({
        status: "rejected",
        publicVisibility: false,
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(testimonials.id, item.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "testimonial_rejected",
      resourceType: "testimonial",
      resourceId: item.id,
      metadata: { professionalId: profId },
    });

    return rejected!;
  });
}

export async function withdrawTestimonial(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawTestimonialId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const id = z.string().uuid().parse(rawTestimonialId);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [item] = await tx
      .select()
      .from(testimonials)
      .where(
        and(
          eq(testimonials.organizationId, ctx.organization.id),
          eq(testimonials.professionalId, profId),
          eq(testimonials.id, id)
        )
      )
      .for("update")
      .limit(1);
    if (!item) {
      throw new NotFoundError("Testimonial not found");
    }

    const now = new Date();
    const [withdrawn] = await tx
      .update(testimonials)
      .set({
        status: "withdrawn",
        publicVisibility: false,
        withdrawnAt: now,
        updatedAt: now,
      })
      .where(eq(testimonials.id, item.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "testimonial_withdrawn",
      resourceType: "testimonial",
      resourceId: item.id,
      metadata: { professionalId: profId },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "testimonial.withdrawn",
      aggregateType: "testimonial",
      aggregateId: item.id,
      payload: { testimonialId: item.id, professionalId: profId },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return withdrawn!;
  });
}

