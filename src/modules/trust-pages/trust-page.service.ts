import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { widgetConfigs } from "@/db/schema/security";
import {
  trustPages,
  trustPageSlugHistory,
  trustPageVersions,
} from "@/db/schema/trust-pages";
import { buildPaginationMeta, paginationQuerySchema } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { assertContentPublicationEligible } from "@/modules/compliance/publication.service";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findOrganizationById } from "@/modules/organizations/organization.repository";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import {
  getTrustedProfessionalContext,
  type TrustedProfessionalContext,
} from "@/modules/trust/trusted-context.service";
import {
  buildWhatsAppClickToChatUrl,
  changeSlugSchema,
  createTrustPageSchema,
  normalizeAndValidateSlug,
  publishTrustPageSchema,
  updateTrustPageDraftSchema,
  websiteDraftConfigSchema,
  type WebsiteDraftConfig,
} from "./trust-page.schemas";

export type TrustPageRecord = typeof trustPages.$inferSelect;
export type TrustPageVersionRecord = typeof trustPageVersions.$inferSelect;

export interface TrustPageReadiness {
  ready: boolean;
  blockingIssues: string[];
  warnings: string[];
  dependencyVersions: TrustedProfessionalContext["provenance"] | null;
}

export interface TrustPageSnapshot {
  schemaVersion: 1;
  publishedAt: string;
  slug: string;
  publicId: string;
  pageTitle: string;
  headline: string;
  introduction: string | null;
  enabledSections: string[];
  theme: WebsiteDraftConfig["theme"];
  seo: WebsiteDraftConfig["seo"];
  brand: TrustedProfessionalContext["brandContext"]["brand"];
  credentials: Array<{
    credentialId: string;
    credentialType: string;
    credentialIdentifier: string;
    issuingAuthority: string;
    title: string;
    verificationLabel: string;
  }>;
  disclosures: Array<{
    disclosureId: string;
    title: string;
    disclosureText: string;
    language: string;
  }>;
  facts: Array<{
    factId: string;
    factType: string;
    displayValue: string;
  }>;
  assets: TrustedProfessionalContext["assets"];
  testimonials: TrustedProfessionalContext["testimonials"];
  approvedContentVersionIds?: string[];
  ctas: {
    whatsappUrl: string | null;
    email: string | null;
    phone: string | null;
    websiteUrl: string | null;
  };
  widgetPublicId: string | null;
}

export async function createTrustPage(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<TrustPageRecord> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createTrustPageSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }
  const slug = normalizeAndValidateSlug(parsed.data.slug);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalById(tx, ctx.organization.id, profId);
    if (!prof || prof.status === "archived") {
      throw new NotFoundError("Professional not found");
    }
    assertCanManageProfessional(ctx, prof);

    const existingSlug = await tx
      .select({ id: trustPages.id })
      .from(trustPages)
      .where(eq(trustPages.slug, slug))
      .limit(1);
    const oldSlug = await tx
      .select({ id: trustPageSlugHistory.id })
      .from(trustPageSlugHistory)
      .where(eq(trustPageSlugHistory.slug, slug))
      .limit(1);
    if (existingSlug[0] || oldSlug[0]) {
      throw new ConflictError(`Slug "${slug}" is already taken`);
    }

    if (parsed.data.widgetConfigId) {
      const [w] = await tx
        .select({ id: widgetConfigs.id })
        .from(widgetConfigs)
        .where(
          and(
            eq(widgetConfigs.organizationId, ctx.organization.id),
            eq(widgetConfigs.id, parsed.data.widgetConfigId)
          )
        )
        .limit(1);
      if (!w) {
        throw new NotFoundError("Widget configuration not found in organization");
      }
    }

    const publicId = `id_${randomBytes(10).toString("hex")}`;
    const now = new Date();

    const [created] = await tx
      .insert(trustPages)
      .values({
        organizationId: ctx.organization.id,
        professionalId: prof.id,
        slug,
        publicId,
        status: "draft",
        currentDraftConfig: parsed.data.config,
        draftRevision: 1,
        widgetConfigId: parsed.data.widgetConfigId ?? null,
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning();

    if (!created) {
      throw new ConflictError(
        "Active Trust Page already exists for this professional or slug"
      );
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "trust_page_created",
      resourceType: "trust_page",
      resourceId: created.id,
      metadata: { professionalId: prof.id, slug, publicId },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "trust_page.created",
      aggregateType: "trust_page",
      aggregateId: created.id,
      payload: { trustPageId: created.id, professionalId: prof.id, slug },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return created;
  });
}

export async function getTrustPage(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  db: Database = getDb()
): Promise<TrustPageRecord> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const [page] = await db
    .select()
    .from(trustPages)
    .where(
      and(
        eq(trustPages.organizationId, ctx.organization.id),
        eq(trustPages.professionalId, profId)
      )
    )
    .limit(1);
  if (!page) {
    throw new NotFoundError("Trust Page not found");
  }
  return page;
}

export async function updateTrustPageDraft(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<TrustPageRecord> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = updateTrustPageDraftSchema.safeParse(rawBody);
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

    const [page] = await tx
      .select()
      .from(trustPages)
      .where(
        and(
          eq(trustPages.organizationId, ctx.organization.id),
          eq(trustPages.professionalId, prof.id)
        )
      )
      .for("update")
      .limit(1);
    if (!page || page.status === "archived") {
      throw new NotFoundError("Trust Page not found or archived");
    }
    if (
      parsed.data.expectedRevision !== undefined &&
      page.draftRevision !== parsed.data.expectedRevision
    ) {
      throw new ConflictError("Trust Page draft was modified concurrently");
    }

    const [updated] = await tx
      .update(trustPages)
      .set({
        currentDraftConfig: parsed.data.config,
        draftRevision: page.draftRevision + 1,
        ...(parsed.data.widgetConfigId !== undefined
          ? { widgetConfigId: parsed.data.widgetConfigId }
          : {}),
        updatedBy: ctx.user.id,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(trustPages.id, page.id),
          eq(trustPages.draftRevision, page.draftRevision)
        )
      )
      .returning();

    if (!updated) {
      throw new ConflictError("Concurrent Trust Page draft update conflict");
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "trust_page_updated",
      resourceType: "trust_page",
      resourceId: updated.id,
      metadata: { draftRevision: updated.draftRevision },
    });

    return updated;
  });
}

export async function changeTrustPageSlug(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<TrustPageRecord> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = changeSlugSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }
  const newSlug = normalizeAndValidateSlug(parsed.data.slug);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [page] = await tx
      .select()
      .from(trustPages)
      .where(
        and(
          eq(trustPages.organizationId, ctx.organization.id),
          eq(trustPages.professionalId, profId)
        )
      )
      .for("update")
      .limit(1);
    if (!page || page.status === "archived") {
      throw new NotFoundError("Trust Page not found");
    }
    if (page.slug === newSlug) {
      return page;
    }

    const existing = await tx
      .select({ id: trustPages.id })
      .from(trustPages)
      .where(eq(trustPages.slug, newSlug))
      .limit(1);
    const oldHist = await tx
      .select({ id: trustPageSlugHistory.id })
      .from(trustPageSlugHistory)
      .where(eq(trustPageSlugHistory.slug, newSlug))
      .limit(1);
    if (existing[0] || oldHist[0]) {
      throw new ConflictError(`Slug "${newSlug}" is already taken`);
    }

    await tx
      .insert(trustPageSlugHistory)
      .values({
        organizationId: ctx.organization.id,
        trustPageId: page.id,
        slug: page.slug,
      })
      .onConflictDoNothing();

    const [updated] = await tx
      .update(trustPages)
      .set({
        slug: newSlug,
        updatedBy: ctx.user.id,
        updatedAt: new Date(),
      })
      .where(eq(trustPages.id, page.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "trust_page_slug_changed",
      resourceType: "trust_page",
      resourceId: page.id,
      metadata: { oldSlug: page.slug, newSlug },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "trust_page.slug_changed",
      aggregateType: "trust_page",
      aggregateId: page.id,
      payload: { trustPageId: page.id, professionalId: profId, newSlug },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return updated!;
  });
}

export async function getTrustPagePublicationReadiness(
  organizationId: string,
  professionalId: string,
  page: TrustPageRecord,
  db: Database = getDb()
): Promise<TrustPageReadiness> {
  const blockingIssues: string[] = [];
  const warnings: string[] = [];

  if (page.status === "archived" || page.status === "suspended") {
    blockingIssues.push(`Trust Page is ${page.status}`);
  }

  const parsedConfig = websiteDraftConfigSchema.safeParse(page.currentDraftConfig);
  if (!parsedConfig.success) {
    blockingIssues.push("Draft website configuration is invalid");
  }

  let trustedCtx: TrustedProfessionalContext | null = null;
  try {
    trustedCtx = await getTrustedProfessionalContext(
      organizationId,
      professionalId,
      { db }
    );
  } catch (err) {
    blockingIssues.push(
      err instanceof Error
        ? err.message
        : "Trusted Professional Context is unavailable"
    );
    return {
      ready: false,
      blockingIssues,
      warnings,
      dependencyVersions: null,
    };
  }

  if (trustedCtx.disclosures.length === 0) {
    blockingIssues.push("At least one approved disclosure is required");
  }

  if (parsedConfig.success) {
    const cfg = parsedConfig.data;
    const credIds = new Set(
      trustedCtx.credentials
        .filter((c) => c.publicVisibility)
        .map((c) => c.credentialId)
    );
    for (const id of cfg.selectedCredentialIds) {
      if (!credIds.has(id)) {
        blockingIssues.push(`Selected credential ${id} is not eligible/public`);
      }
    }

    const assetIds = new Set(trustedCtx.assets.map((a) => a.assetId));
    for (const id of cfg.selectedAssetIds) {
      if (!assetIds.has(id)) {
        blockingIssues.push(`Selected brand asset ${id} is not public-eligible`);
      }
    }

    const factIds = new Set(
      trustedCtx.facts.filter((f) => f.publicVisibility).map((f) => f.factId)
    );
    for (const id of cfg.selectedFactIds) {
      if (!factIds.has(id)) {
        blockingIssues.push(`Selected fact ${id} is not public-eligible`);
      }
    }

    if (
      cfg.enabledSections.includes("testimonials") &&
      trustedCtx.testimonials.length === 0
    ) {
      warnings.push("Testimonials section enabled but no public testimonials exist");
    }
  }

  return {
    ready: blockingIssues.length === 0,
    blockingIssues,
    warnings,
    dependencyVersions: trustedCtx.provenance,
  };
}

export function buildTrustPageSnapshot(input: {
  page: TrustPageRecord;
  config: WebsiteDraftConfig;
  trustedContext: TrustedProfessionalContext;
  widgetPublicId: string | null;
  now?: Date;
}): TrustPageSnapshot {
  const now = input.now ?? new Date();
  const brand = input.trustedContext.brandContext.brand;

  const credentials = input.trustedContext.credentials
    .filter(
      (c) =>
        c.publicVisibility &&
        (input.config.selectedCredentialIds.length === 0 ||
          input.config.selectedCredentialIds.includes(c.credentialId))
    )
    .map((c) => ({
      credentialId: c.credentialId,
      credentialType: c.credentialType,
      credentialIdentifier: c.credentialIdentifier,
      issuingAuthority: c.issuingAuthority,
      title: c.title,
      verificationLabel:
        c.verificationStatus === "independently_verified"
          ? "Independently Verified"
          : "Internally Approved (Self-Submitted)",
    }));

  const facts = input.trustedContext.facts
    .filter(
      (f) =>
        f.publicVisibility &&
        (input.config.selectedFactIds.length === 0 ||
          input.config.selectedFactIds.includes(f.factId))
    )
    .map((f) => ({
      factId: f.factId,
      factType: f.factType,
      displayValue: f.displayValue,
    }));

  const assets = input.trustedContext.assets.filter(
    (a) =>
      input.config.selectedAssetIds.length === 0 ||
      input.config.selectedAssetIds.includes(a.assetId)
  );

  const testimonials = input.config.enabledSections.includes("testimonials")
    ? input.trustedContext.testimonials.filter(
        (t) =>
          input.config.selectedTestimonialIds.length === 0 ||
          input.config.selectedTestimonialIds.includes(t.testimonialId)
      )
    : [];

  return {
    schemaVersion: 1,
    publishedAt: now.toISOString(),
    slug: input.page.slug,
    publicId: input.page.publicId,
    pageTitle: input.config.pageTitle,
    headline: input.config.headline,
    introduction: input.config.introduction ?? null,
    enabledSections: input.config.enabledSections,
    theme: input.config.theme,
    seo: input.config.seo,
    brand,
    credentials,
    disclosures: input.trustedContext.disclosures.map((d) => ({
      disclosureId: d.disclosureId,
      title: d.title,
      disclosureText: d.disclosureText,
      language: d.language,
    })),
    facts,
    assets,
    testimonials,
    approvedContentVersionIds: input.config.approvedContentVersionIds,
    ctas: {
      whatsappUrl: buildWhatsAppClickToChatUrl(
        brand.publicContact.whatsappBusinessNumber,
        input.config.whatsappPrefillText
      ),
      email: brand.publicContact.businessEmail,
      phone: brand.publicContact.businessPhone,
      websiteUrl: brand.publicContact.websiteUrl,
    },
    widgetPublicId: input.config.enableWidget ? input.widgetPublicId : null,
  };
}

export async function publishTrustPage(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<{ page: TrustPageRecord; version: TrustPageVersionRecord }> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = publishTrustPageSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError("expectedRevision is required to publish");
  }

  const { assertFeatureEntitled } = await import(
    "@/modules/platform-admin/entitlements.service"
  );
  await assertFeatureEntitled(ctx.organization.id, "trust_page_publishing", db);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [page] = await tx
      .select()
      .from(trustPages)
      .where(
        and(
          eq(trustPages.organizationId, ctx.organization.id),
          eq(trustPages.professionalId, profId)
        )
      )
      .for("update")
      .limit(1);
    if (!page || page.status === "archived" || page.status === "suspended") {
      throw new NotFoundError("Trust Page not found or ineligible");
    }
    if (page.draftRevision !== parsed.data.expectedRevision) {
      throw new ConflictError("Draft revision mismatch; refresh before publishing");
    }

    const readiness = await getTrustPagePublicationReadiness(
      ctx.organization.id,
      profId,
      page,
      tx as unknown as Database
    );
    if (!readiness.ready) {
      throw new UnprocessableEntityError(
        `Trust Page is not ready to publish: ${readiness.blockingIssues.join("; ")}`
      );
    }

    const trustedContext = await getTrustedProfessionalContext(
      ctx.organization.id,
      profId,
      { db: tx as unknown as Database }
    );
    const config = websiteDraftConfigSchema.parse(page.currentDraftConfig);

    for (const contentVerId of config.approvedContentVersionIds) {
      const eligibility = await assertContentPublicationEligible(
        ctx.organization.id,
        profId,
        contentVerId,
        "website",
        tx as unknown as Database
      );
      if (!eligibility.eligible) {
        throw new UnprocessableEntityError(
          `Referenced content version ${contentVerId} is not authorized for website publication: ${eligibility.reason ?? "ineligible"}`
        );
      }
    }

    let widgetPublicId: string | null = null;
    if (config.enableWidget && page.widgetConfigId) {
      const [w] = await tx
        .select({ publicId: widgetConfigs.publicId, enabled: widgetConfigs.enabled })
        .from(widgetConfigs)
        .where(
          and(
            eq(widgetConfigs.organizationId, ctx.organization.id),
            eq(widgetConfigs.id, page.widgetConfigId)
          )
        )
        .limit(1);
      if (w?.enabled) {
        widgetPublicId = w.publicId;
      }
    }

    const now = new Date();
    const snapshot = buildTrustPageSnapshot({
      page,
      config,
      trustedContext,
      widgetPublicId,
      now,
    });
    const snapshotHash = createHash("sha256")
      .update(JSON.stringify(snapshot))
      .digest("hex");

    const verRows = await tx
      .select({
        maxVer: sql<number>`COALESCE(MAX(${trustPageVersions.versionNumber}), 0)::int`,
      })
      .from(trustPageVersions)
      .where(eq(trustPageVersions.trustPageId, page.id));
    const nextVer = (verRows[0]?.maxVer ?? 0) + 1;

    const [version] = await tx
      .insert(trustPageVersions)
      .values({
        organizationId: ctx.organization.id,
        trustPageId: page.id,
        versionNumber: nextVer,
        slug: page.slug,
        snapshotData: snapshot as unknown as Record<string, unknown>,
        dependencies: trustedContext.provenance as unknown as Record<string, unknown>,
        snapshotHash,
        publishedBy: ctx.user.id,
        publishedAt: now,
        createdAt: now,
      })
      .returning();

    const [updatedPage] = await tx
      .update(trustPages)
      .set({
        status: "published",
        publishedVersionId: version!.id,
        updatedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(eq(trustPages.id, page.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "trust_page_published",
      resourceType: "trust_page",
      resourceId: page.id,
      metadata: { versionId: version!.id, versionNumber: nextVer, slug: page.slug },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "trust_page.published",
      aggregateType: "trust_page",
      aggregateId: page.id,
      payload: {
        trustPageId: page.id,
        professionalId: profId,
        versionId: version!.id,
        slug: page.slug,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return { page: updatedPage!, version: version! };
  });
}

export async function unpublishTrustPage(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  db: Database = getDb()
): Promise<TrustPageRecord> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [page] = await tx
      .select()
      .from(trustPages)
      .where(
        and(
          eq(trustPages.organizationId, ctx.organization.id),
          eq(trustPages.professionalId, profId)
        )
      )
      .for("update")
      .limit(1);
    if (!page) {
      throw new NotFoundError("Trust Page not found");
    }

    const now = new Date();
    const [updated] = await tx
      .update(trustPages)
      .set({
        status: "unpublished",
        updatedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(eq(trustPages.id, page.id))
      .returning();

    if (page.publishedVersionId) {
      await tx
        .update(trustPageVersions)
        .set({ unpublishedAt: now })
        .where(eq(trustPageVersions.id, page.publishedVersionId));
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "trust_page_unpublished",
      resourceType: "trust_page",
      resourceId: page.id,
      metadata: { slug: page.slug },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "trust_page.unpublished",
      aggregateType: "trust_page",
      aggregateId: page.id,
      payload: { trustPageId: page.id, professionalId: profId },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return updated!;
  });
}

export async function archiveTrustPage(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  db: Database = getDb()
): Promise<TrustPageRecord> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [page] = await tx
      .select()
      .from(trustPages)
      .where(
        and(
          eq(trustPages.organizationId, ctx.organization.id),
          eq(trustPages.professionalId, profId)
        )
      )
      .for("update")
      .limit(1);
    if (!page) {
      throw new NotFoundError("Trust Page not found");
    }

    const now = new Date();
    const [archived] = await tx
      .update(trustPages)
      .set({
        status: "archived",
        archivedAt: now,
        updatedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(eq(trustPages.id, page.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "trust_page_archived",
      resourceType: "trust_page",
      resourceId: page.id,
      metadata: { slug: page.slug },
    });

    return archived!;
  });
}

export async function listTrustPageVersions(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = paginationQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError("Invalid pagination query");
  }

  const page = await getTrustPage(ctx, profId, db);
  const whereClause = and(
    eq(trustPageVersions.organizationId, ctx.organization.id),
    eq(trustPageVersions.trustPageId, page.id)
  );
  const offset = (parsed.data.page - 1) * parsed.data.limit;
  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(trustPageVersions)
      .where(whereClause)
      .orderBy(desc(trustPageVersions.versionNumber))
      .limit(parsed.data.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(trustPageVersions)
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

/**
 * Validates that a published Trust Page's critical organization, professional,
 * and disclosure dependencies remain currently eligible.
 */
export async function validatePublishedTrustDependencies(
  page: TrustPageRecord,
  db: Database = getDb()
): Promise<{ valid: boolean; reason?: string }> {
  if (page.status !== "published" || !page.publishedVersionId) {
    return { valid: false, reason: "not_published" };
  }
  const org = await findOrganizationById(db, page.organizationId);
  if (!org || org.status !== "active") {
    return { valid: false, reason: "organization_inactive" };
  }
  const prof = await findProfessionalById(
    db,
    page.organizationId,
    page.professionalId
  );
  if (!prof || prof.status !== "active") {
    return { valid: false, reason: "professional_inactive" };
  }
  return { valid: true };
}

