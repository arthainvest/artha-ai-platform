import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  brandPassports,
  brandPassportVersions,
  professionals,
} from "@/db/schema/brand-passport";
import { organizationMemberships } from "@/db/schema/memberships";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  findProfessionalById,
  findProfessionalByIdForUpdate,
} from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import {
  evaluateBrandOnboarding,
  type OnboardingProgressSummary,
} from "./brand-passport.onboarding";
import {
  computeBrandContentHash,
  findBrandPassportByProfessionalId,
  findBrandPassportByProfessionalIdForUpdate,
  findBrandVersionById,
  findBrandVersionByIdForUpdate,
  getNextBrandVersionNumber,
  listBrandVersionsPaginated,
  type BrandPassportRecord,
  type BrandPassportVersionRecord,
} from "./brand-passport.repository";
import {
  approveBrandVersionSchema,
  createDraftFromVersionSchema,
  initializeBrandPassportSchema,
  listBrandVersionsQuerySchema,
  rejectBrandVersionSchema,
  submitBrandVersionSchema,
  updateBrandDraftSchema,
  type BrandPreferences,
  type BrandProfileData,
  type CommunicationPreferences,
} from "./brand-passport.schemas";
import { assertValidBrandVersionTransition } from "./brand-passport.transitions";

export interface BrandPassportSummaryDto {
  passport: BrandPassportRecord;
  currentDraftVersion: BrandPassportVersionRecord | null;
  approvedVersion: BrandPassportVersionRecord | null;
}

export async function initializeBrandPassport(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<BrandPassportSummaryDto> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!profIdParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = initializeBrandPassportSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalByIdForUpdate(
      tx,
      ctx.organization.id,
      profIdParsed.data
    );
    if (!prof) {
      throw new NotFoundError("Professional not found");
    }
    assertCanManageProfessional(ctx, prof);
    if (prof.status === "archived" || prof.status === "suspended") {
      throw new UnprocessableEntityError(
        `Cannot initialize Brand Passport for a ${prof.status} professional`
      );
    }

    const existing = await findBrandPassportByProfessionalIdForUpdate(
      tx,
      ctx.organization.id,
      prof.id
    );
    if (existing && existing.lifecycleStatus !== "archived") {
      throw new ConflictError(
        "An active Brand Passport already exists for this professional"
      );
    }

    const now = new Date();
    const [passport] = await tx
      .insert(brandPassports)
      .values({
        organizationId: ctx.organization.id,
        professionalId: prof.id,
        lifecycleStatus: "draft",
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const contentHash = computeBrandContentHash({
      schemaVersion: 1,
      profileData: parsed.data.profileData,
      brandPreferences: parsed.data.brandPreferences,
      communicationPreferences: parsed.data.communicationPreferences,
    });

    const [version] = await tx
      .insert(brandPassportVersions)
      .values({
        organizationId: ctx.organization.id,
        brandPassportId: passport!.id,
        versionNumber: 1,
        revision: 1,
        status: "draft",
        schemaVersion: 1,
        profileData: parsed.data.profileData,
        brandPreferences: parsed.data.brandPreferences,
        communicationPreferences: parsed.data.communicationPreferences,
        createdBy: ctx.user.id,
        contentHash,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const [updatedPassport] = await tx
      .update(brandPassports)
      .set({ currentDraftVersionId: version!.id, updatedAt: now })
      .where(eq(brandPassports.id, passport!.id))
      .returning();

    const onboarding = evaluateBrandOnboarding(
      prof.vertical,
      parsed.data.profileData,
      parsed.data.communicationPreferences,
      false
    );
    await tx
      .update(professionals)
      .set({
        onboardingStatus: onboarding.derivedStatus,
        updatedAt: now,
      })
      .where(eq(professionals.id, prof.id));

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_passport_created",
      resourceType: "brand_passport",
      resourceId: passport!.id,
      metadata: { professionalId: prof.id, versionId: version!.id },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "brand_passport.created",
      aggregateType: "brand_passport",
      aggregateId: passport!.id,
      payload: {
        brandPassportId: passport!.id,
        professionalId: prof.id,
        versionId: version!.id,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return {
      passport: updatedPassport!,
      currentDraftVersion: version!,
      approvedVersion: null,
    };
  });
}

export async function getBrandPassportSummary(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  db: Database = getDb()
): Promise<BrandPassportSummaryDto> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!profIdParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }

  const prof = await findProfessionalById(
    db,
    ctx.organization.id,
    profIdParsed.data
  );
  if (!prof) {
    throw new NotFoundError("Professional not found");
  }

  const passport = await findBrandPassportByProfessionalId(
    db,
    ctx.organization.id,
    prof.id
  );
  if (!passport) {
    throw new NotFoundError("Brand Passport not found");
  }

  const [currentDraftVersion, approvedVersion] = await Promise.all([
    passport.currentDraftVersionId
      ? findBrandVersionById(
          db,
          ctx.organization.id,
          passport.id,
          passport.currentDraftVersionId
        )
      : null,
    passport.approvedVersionId
      ? findBrandVersionById(
          db,
          ctx.organization.id,
          passport.id,
          passport.approvedVersionId
        )
      : null,
  ]);

  return {
    passport,
    currentDraftVersion,
    approvedVersion,
  };
}

export async function updateBrandDraft(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<BrandPassportVersionRecord> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!profIdParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = updateBrandDraftSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalByIdForUpdate(
      tx,
      ctx.organization.id,
      profIdParsed.data
    );
    if (!prof) {
      throw new NotFoundError("Professional not found");
    }
    assertCanManageProfessional(ctx, prof);
    if (prof.status === "archived" || prof.status === "suspended") {
      throw new UnprocessableEntityError(
        `Cannot edit Brand Passport for a ${prof.status} professional`
      );
    }

    const passport = await findBrandPassportByProfessionalIdForUpdate(
      tx,
      ctx.organization.id,
      prof.id
    );
    if (!passport || !passport.currentDraftVersionId) {
      throw new NotFoundError("No active draft Brand Passport version found");
    }

    const draft = await findBrandVersionByIdForUpdate(
      tx,
      ctx.organization.id,
      passport.id,
      passport.currentDraftVersionId
    );
    if (!draft) {
      throw new NotFoundError("Draft version not found");
    }
    if (draft.status !== "draft") {
      throw new UnprocessableEntityError(
        `Version ${draft.versionNumber} is "${draft.status}" and immutable; create a new draft first`
      );
    }
    if (
      parsed.data.expectedRevision !== undefined &&
      draft.revision !== parsed.data.expectedRevision
    ) {
      throw new ConflictError(
        "Draft was modified concurrently; refresh and retry with the latest revision"
      );
    }

    const mergedProfile = {
      ...(draft.profileData as BrandProfileData),
      ...(parsed.data.profileData ?? {}),
    };
    const mergedBrand = {
      ...(draft.brandPreferences as BrandPreferences),
      ...(parsed.data.brandPreferences ?? {}),
    };
    const mergedComm = {
      ...(draft.communicationPreferences as CommunicationPreferences),
      ...(parsed.data.communicationPreferences ?? {}),
    };

    const contentHash = computeBrandContentHash({
      schemaVersion: draft.schemaVersion,
      profileData: mergedProfile,
      brandPreferences: mergedBrand,
      communicationPreferences: mergedComm,
    });

    const now = new Date();
    const [updated] = await tx
      .update(brandPassportVersions)
      .set({
        profileData: mergedProfile,
        brandPreferences: mergedBrand,
        communicationPreferences: mergedComm,
        revision: draft.revision + 1,
        contentHash,
        updatedAt: now,
      })
      .where(
        and(
          eq(brandPassportVersions.id, draft.id),
          eq(brandPassportVersions.revision, draft.revision)
        )
      )
      .returning();

    if (!updated) {
      throw new ConflictError("Concurrent draft update conflict");
    }

    const onboarding = evaluateBrandOnboarding(
      prof.vertical,
      mergedProfile,
      mergedComm,
      Boolean(passport.approvedVersionId)
    );
    await tx
      .update(professionals)
      .set({
        onboardingStatus: onboarding.derivedStatus,
        updatedAt: now,
      })
      .where(eq(professionals.id, prof.id));

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_passport_draft_updated",
      resourceType: "brand_passport_version",
      resourceId: updated.id,
      metadata: {
        brandPassportId: passport.id,
        versionNumber: updated.versionNumber,
        revision: updated.revision,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "brand_passport.updated",
      aggregateType: "brand_passport",
      aggregateId: passport.id,
      payload: {
        brandPassportId: passport.id,
        versionId: updated.id,
        versionNumber: updated.versionNumber,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return updated;
  });
}

export async function createNewDraftFromVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<BrandPassportVersionRecord> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!profIdParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = createDraftFromVersionSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalByIdForUpdate(
      tx,
      ctx.organization.id,
      profIdParsed.data
    );
    if (!prof) {
      throw new NotFoundError("Professional not found");
    }
    assertCanManageProfessional(ctx, prof);
    if (prof.status === "archived") {
      throw new UnprocessableEntityError(
        "Archived professionals cannot create new Brand Passport drafts"
      );
    }

    const passport = await findBrandPassportByProfessionalIdForUpdate(
      tx,
      ctx.organization.id,
      prof.id
    );
    if (!passport) {
      throw new NotFoundError("Brand Passport not found");
    }

    if (passport.currentDraftVersionId) {
      const current = await findBrandVersionById(
        tx,
        ctx.organization.id,
        passport.id,
        passport.currentDraftVersionId
      );
      if (current && current.status === "draft") {
        throw new ConflictError(
          `Draft version ${current.versionNumber} already exists; edit or submit it first`
        );
      }
    }

    const sourceId =
      parsed.data.sourceVersionId ??
      passport.approvedVersionId ??
      passport.currentDraftVersionId;
    if (!sourceId) {
      throw new NotFoundError("No source version available to clone");
    }

    const source = await findBrandVersionById(
      tx,
      ctx.organization.id,
      passport.id,
      sourceId
    );
    if (!source) {
      throw new NotFoundError("Source Brand Passport version not found");
    }

    const nextVer = await getNextBrandVersionNumber(tx, passport.id);
    const now = new Date();
    const [created] = await tx
      .insert(brandPassportVersions)
      .values({
        organizationId: ctx.organization.id,
        brandPassportId: passport.id,
        versionNumber: nextVer,
        revision: 1,
        status: "draft",
        schemaVersion: source.schemaVersion,
        profileData: source.profileData,
        brandPreferences: source.brandPreferences,
        communicationPreferences: source.communicationPreferences,
        createdBy: ctx.user.id,
        contentHash: source.contentHash,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await tx
      .update(brandPassports)
      .set({ currentDraftVersionId: created!.id, updatedAt: now })
      .where(eq(brandPassports.id, passport.id));

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_passport_draft_created",
      resourceType: "brand_passport_version",
      resourceId: created!.id,
      metadata: {
        brandPassportId: passport.id,
        versionNumber: created!.versionNumber,
        sourceVersionId: source.id,
      },
    });

    return created!;
  });
}

export async function submitBrandPassportVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<BrandPassportVersionRecord> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!profIdParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = submitBrandVersionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalByIdForUpdate(
      tx,
      ctx.organization.id,
      profIdParsed.data
    );
    if (!prof) {
      throw new NotFoundError("Professional not found");
    }
    assertCanManageProfessional(ctx, prof);
    if (prof.status === "archived" || prof.status === "suspended") {
      throw new UnprocessableEntityError(
        `Cannot submit Brand Passport for a ${prof.status} professional`
      );
    }

    const passport = await findBrandPassportByProfessionalIdForUpdate(
      tx,
      ctx.organization.id,
      prof.id
    );
    if (!passport) {
      throw new NotFoundError("Brand Passport not found");
    }

    const version = await findBrandVersionByIdForUpdate(
      tx,
      ctx.organization.id,
      passport.id,
      parsed.data.versionId
    );
    if (!version) {
      throw new NotFoundError("Brand Passport version not found");
    }
    assertValidBrandVersionTransition(version.status, "submitted");

    const onboarding = evaluateBrandOnboarding(
      prof.vertical,
      version.profileData as BrandProfileData,
      version.communicationPreferences as CommunicationPreferences,
      Boolean(passport.approvedVersionId)
    );
    if (!onboarding.readiness.brandingFieldsComplete) {
      throw new UnprocessableEntityError(
        `Incomplete required onboarding fields: ${onboarding.missingRequiredFields.join(", ")}`
      );
    }

    const now = new Date();
    const [submitted] = await tx
      .update(brandPassportVersions)
      .set({
        status: "submitted",
        submittedBy: ctx.user.id,
        submittedAt: now,
        updatedAt: now,
      })
      .where(eq(brandPassportVersions.id, version.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_passport_submitted",
      resourceType: "brand_passport_version",
      resourceId: submitted!.id,
      metadata: {
        brandPassportId: passport.id,
        versionNumber: submitted!.versionNumber,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "brand_passport.submitted",
      aggregateType: "brand_passport",
      aggregateId: passport.id,
      payload: {
        brandPassportId: passport.id,
        versionId: submitted!.id,
        versionNumber: submitted!.versionNumber,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return submitted!;
  });
}

export async function approveBrandPassportVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<BrandPassportVersionRecord> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!profIdParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = approveBrandVersionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalByIdForUpdate(
      tx,
      ctx.organization.id,
      profIdParsed.data
    );
    if (!prof) {
      throw new NotFoundError("Professional not found");
    }
    if (prof.status === "archived" || prof.status === "suspended") {
      throw new UnprocessableEntityError(
        `Cannot approve Brand Passport for a ${prof.status} professional`
      );
    }

    const passport = await findBrandPassportByProfessionalIdForUpdate(
      tx,
      ctx.organization.id,
      prof.id
    );
    if (!passport) {
      throw new NotFoundError("Brand Passport not found");
    }

    const version = await findBrandVersionByIdForUpdate(
      tx,
      ctx.organization.id,
      passport.id,
      parsed.data.versionId
    );
    if (!version) {
      throw new NotFoundError("Brand Passport version not found");
    }
    assertValidBrandVersionTransition(version.status, "approved");

    // Separation of duties in multi-member organizations
    const activeMembersRows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.organizationId, ctx.organization.id),
          eq(organizationMemberships.status, "active")
        )
      );
    const activeMemberCount = activeMembersRows[0]?.count ?? 1;
    if (activeMemberCount > 1 && version.submittedBy === ctx.user.id) {
      throw new ForbiddenError(
        "Submitters cannot approve their own Brand Passport version in a multi-member organization"
      );
    }

    const now = new Date();
    if (passport.approvedVersionId && passport.approvedVersionId !== version.id) {
      await tx
        .update(brandPassportVersions)
        .set({ status: "superseded", updatedAt: now })
        .where(
          and(
            eq(brandPassportVersions.id, passport.approvedVersionId),
            eq(brandPassportVersions.status, "approved")
          )
        );
    }

    const [approved] = await tx
      .update(brandPassportVersions)
      .set({
        status: "approved",
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason ?? null,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(brandPassportVersions.id, version.id))
      .returning();

    await tx
      .update(brandPassports)
      .set({
        approvedVersionId: approved!.id,
        currentDraftVersionId: null,
        lifecycleStatus: "active",
        updatedAt: now,
      })
      .where(eq(brandPassports.id, passport.id));

    await tx
      .update(professionals)
      .set({
        status: prof.status === "draft" ? "active" : prof.status,
        onboardingStatus: "completed",
        updatedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(eq(professionals.id, prof.id));

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_passport_approved",
      resourceType: "brand_passport_version",
      resourceId: approved!.id,
      metadata: {
        brandPassportId: passport.id,
        versionNumber: approved!.versionNumber,
        selfReviewedSingleMemberOrg:
          activeMemberCount === 1 && version.submittedBy === ctx.user.id,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "brand_passport.approved",
      aggregateType: "brand_passport",
      aggregateId: passport.id,
      payload: {
        brandPassportId: passport.id,
        professionalId: prof.id,
        versionId: approved!.id,
        versionNumber: approved!.versionNumber,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return approved!;
  });
}

export async function rejectBrandPassportVersion(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<BrandPassportVersionRecord> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!profIdParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = rejectBrandVersionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalByIdForUpdate(
      tx,
      ctx.organization.id,
      profIdParsed.data
    );
    if (!prof) {
      throw new NotFoundError("Professional not found");
    }

    const passport = await findBrandPassportByProfessionalIdForUpdate(
      tx,
      ctx.organization.id,
      prof.id
    );
    if (!passport) {
      throw new NotFoundError("Brand Passport not found");
    }

    const version = await findBrandVersionByIdForUpdate(
      tx,
      ctx.organization.id,
      passport.id,
      parsed.data.versionId
    );
    if (!version) {
      throw new NotFoundError("Brand Passport version not found");
    }
    assertValidBrandVersionTransition(version.status, "rejected");

    const now = new Date();
    const [rejected] = await tx
      .update(brandPassportVersions)
      .set({
        status: "rejected",
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(brandPassportVersions.id, version.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_passport_rejected",
      resourceType: "brand_passport_version",
      resourceId: rejected!.id,
      metadata: {
        brandPassportId: passport.id,
        versionNumber: rejected!.versionNumber,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "brand_passport.rejected",
      aggregateType: "brand_passport",
      aggregateId: passport.id,
      payload: {
        brandPassportId: passport.id,
        professionalId: prof.id,
        versionId: rejected!.id,
        versionNumber: rejected!.versionNumber,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return rejected!;
  });
}

export async function listBrandPassportVersions(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawQuery: unknown,
  db: Database = getDb()
): Promise<PaginatedResult<BrandPassportVersionRecord>> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!profIdParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }
  const parsed = listBrandVersionsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const passport = await findBrandPassportByProfessionalId(
    db,
    ctx.organization.id,
    profIdParsed.data
  );
  if (!passport) {
    throw new NotFoundError("Brand Passport not found");
  }

  const { items, total } = await listBrandVersionsPaginated(
    db,
    ctx.organization.id,
    passport.id,
    parsed.data.page,
    parsed.data.limit
  );

  return {
    data: items,
    pagination: buildPaginationMeta(parsed.data.page, parsed.data.limit, total),
  };
}

export async function getBrandPassportVersionById(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawVersionId: string,
  db: Database = getDb()
): Promise<BrandPassportVersionRecord> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  const verIdParsed = z.string().uuid().safeParse(rawVersionId);
  if (!profIdParsed.success || !verIdParsed.success) {
    throw new ValidationError("Invalid professional or version ID format");
  }

  const passport = await findBrandPassportByProfessionalId(
    db,
    ctx.organization.id,
    profIdParsed.data
  );
  if (!passport) {
    throw new NotFoundError("Brand Passport not found");
  }

  const version = await findBrandVersionById(
    db,
    ctx.organization.id,
    passport.id,
    verIdParsed.data
  );
  if (!version) {
    throw new NotFoundError("Brand Passport version not found");
  }
  return version;
}

export async function getProfessionalOnboardingStatus(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  db: Database = getDb()
): Promise<OnboardingProgressSummary> {
  const profIdParsed = professionalIdParamSchema.safeParse(rawProfessionalId);
  if (!profIdParsed.success) {
    throw new ValidationError("Invalid professional ID format");
  }

  const prof = await findProfessionalById(
    db,
    ctx.organization.id,
    profIdParsed.data
  );
  if (!prof) {
    throw new NotFoundError("Professional not found");
  }

  const passport = await findBrandPassportByProfessionalId(
    db,
    ctx.organization.id,
    prof.id
  );

  let version: BrandPassportVersionRecord | null = null;
  if (passport) {
    const targetVerId =
      passport.currentDraftVersionId ?? passport.approvedVersionId;
    if (targetVerId) {
      version = await findBrandVersionById(
        db,
        ctx.organization.id,
        passport.id,
        targetVerId
      );
    }
  }

  return evaluateBrandOnboarding(
    prof.vertical,
    (version?.profileData ?? {}) as BrandProfileData,
    (version?.communicationPreferences ?? {}) as CommunicationPreferences,
    Boolean(passport?.approvedVersionId)
  );
}

