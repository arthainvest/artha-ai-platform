import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  contentGenerationRuns,
  contentProjects,
  contentVersions,
} from "@/db/schema/content";
import { buildPaginationMeta } from "@/lib/pagination";
import type { AiProvider } from "@/modules/ai/ai.providers/ai-provider.interface";
import { getAiProvider } from "@/modules/ai/ai.providers/provider.registry";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { assertContentPublicationEligible } from "@/modules/compliance/publication.service";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { computeBrandContentHash } from "@/modules/brand-passport/brand-passport.repository";
import {
  buildBrandTwinContext,
  buildBrandTwinPromptPackage,
} from "@/modules/brand-twin/brand-twin.service";
import {
  getContentTemplateForOrg,
  renderTemplatePrompt,
} from "@/modules/content-templates/template.registry";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import { evaluateContentDraftSafety } from "./content.safety";
import {
  contentIdParamSchema,
  createContentProjectSchema,
  exportContentQuerySchema,
  generateContentSchema,
  listContentProjectsQuerySchema,
  regenerateContentSchema,
  updateContentProjectSchema,
} from "./content.schemas";

export type ContentProjectRecord = typeof contentProjects.$inferSelect;
export type ContentVersionRecord = typeof contentVersions.$inferSelect;
export type ContentGenerationRunRecord = typeof contentGenerationRuns.$inferSelect;

export interface ContentGenerationDeps {
  db?: Database;
  aiProvider?: AiProvider;
}

function parseAiContentPayload(rawText: string, fallbackTitle: string) {
  const trimmed = rawText.trim();
  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      const body =
        typeof parsed.body === "string" && parsed.body.trim().length > 0
          ? parsed.body.trim()
          : trimmed;
      const title =
        typeof parsed.title === "string" && parsed.title.trim().length > 0
          ? parsed.title.trim()
          : fallbackTitle;
      const callToAction =
        typeof parsed.callToAction === "string" && parsed.callToAction.trim().length > 0
          ? parsed.callToAction.trim()
          : null;
      const citationsUsed = Array.isArray(parsed.citationsUsed)
        ? parsed.citationsUsed.filter((c): c is string => typeof c === "string")
        : [];
      return { title, body, callToAction, citationsUsed };
    } catch {
      // Fallback to raw text
    }
  }
  return {
    title: fallbackTitle,
    body: trimmed,
    callToAction: null,
    citationsUsed: [] as string[],
  };
}

function extractPayloadStrings(payload: Record<string, unknown>) {
  return {
    title: typeof payload.title === "string" ? payload.title : "",
    topic: typeof payload.topic === "string" ? payload.topic : "",
    audience: typeof payload.audience === "string" ? payload.audience : null,
    bodyText: typeof payload.bodyText === "string" ? payload.bodyText : "",
    callToAction:
      typeof payload.callToAction === "string" ? payload.callToAction : null,
    disclosuresApplied: Array.isArray(payload.disclosuresApplied)
      ? (payload.disclosuresApplied as Array<Record<string, unknown>>)
      : [],
    citations: Array.isArray(payload.citations)
      ? (payload.citations as Array<Record<string, unknown>>)
      : [],
    changeSummary:
      typeof payload.changeSummary === "string" ? payload.changeSummary : null,
  };
}

async function requireManagedProfessional(
  ctx: AuthorizedRequestContext,
  profId: string,
  db: Database
) {
  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);
  return prof;
}

export async function createContentProject(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createContentProjectSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  await requireManagedProfessional(ctx, profId, db);
  if (ctx.organization.status !== "active") {
    throw new ForbiddenError("Organization is not active");
  }
  const { assertFeatureEntitled } = await import(
    "@/modules/platform-admin/entitlements.service"
  );
  await assertFeatureEntitled(ctx.organization.id, "content_studio", db);
  await assertFeatureEntitled(ctx.organization.id, "ai_brand_twin", db);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    let templateMeta: { id: string; version: number } | null = null;
    if (parsed.data.templateIdOrKey) {
      const tpl = await getContentTemplateForOrg(
        ctx.organization.id,
        parsed.data.templateIdOrKey,
        db
      );
      templateMeta = { id: tpl.id, version: tpl.version };
    }

    const now = new Date();
    const [project] = await tx
      .insert(contentProjects)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        title: parsed.data.title,
        contentType: parsed.data.contentType,
        targetChannel: parsed.data.targetChannel,
        language: parsed.data.language,
        status: "draft",
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    let initialVersion: ContentVersionRecord | null = null;
    if (parsed.data.initialBodyText?.trim() || parsed.data.topic?.trim()) {
      const bodyText = parsed.data.initialBodyText?.trim() ?? "";
      const contentPayload: Record<string, unknown> = {
        title: parsed.data.title,
        topic: parsed.data.topic?.trim() ?? parsed.data.title,
        audience: parsed.data.audience ?? null,
        bodyText,
        callToAction: parsed.data.callToAction ?? null,
        disclosuresApplied: [],
        citations: [],
      };
      const contentHash = computeBrandContentHash({
        schemaVersion: 1,
        profileData: contentPayload,
        brandPreferences: {},
        communicationPreferences: {},
      });

      const [ver] = await tx
        .insert(contentVersions)
        .values({
          organizationId: ctx.organization.id,
          professionalId: profId,
          contentProjectId: project!.id,
          versionNumber: 1,
          revision: 1,
          contentPayload,
          contentHash,
          sourceType: templateMeta ? "template_based" : "manually_created",
          templateId: templateMeta?.id ?? null,
          templateVersion: templateMeta?.version ?? null,
          provenance: {},
          safetyFlags: [],
          createdBy: ctx.user.id,
          createdAt: now,
        })
        .returning();

      initialVersion = ver!;
      await tx
        .update(contentProjects)
        .set({ currentVersionId: ver!.id })
        .where(eq(contentProjects.id, project!.id));
      project!.currentVersionId = ver!.id;
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "content_created",
      resourceType: "content_project",
      resourceId: project!.id,
      metadata: {
        professionalId: profId,
        contentType: project!.contentType,
        hasInitialVersion: Boolean(initialVersion),
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "content.created",
      aggregateType: "content_project",
      aggregateId: project!.id,
      actorUserId: ctx.user.id,
      payload: {
        contentProjectId: project!.id,
        professionalId: profId,
        contentType: project!.contentType,
      },
    });

    return { project: project!, currentVersion: initialVersion };
  });
}

export async function listContentProjects(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = listContentProjectsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  await requireManagedProfessional(ctx, profId, db);
  if (ctx.organization.status !== "active") {
    throw new ForbiddenError("Organization is not active");
  }
  const { assertFeatureEntitled } = await import(
    "@/modules/platform-admin/entitlements.service"
  );
  await assertFeatureEntitled(ctx.organization.id, "content_studio", db);
  await assertFeatureEntitled(ctx.organization.id, "ai_brand_twin", db);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const conditions = [
      eq(contentProjects.organizationId, ctx.organization.id),
      eq(contentProjects.professionalId, profId),
    ];
    if (parsed.data.status) {
      conditions.push(eq(contentProjects.status, parsed.data.status));
    }
    if (parsed.data.contentType) {
      conditions.push(eq(contentProjects.contentType, parsed.data.contentType));
    }

    const offset = (parsed.data.page - 1) * parsed.data.pageSize;
    const [items, countRows] = await Promise.all([
      tx
        .select()
        .from(contentProjects)
        .where(and(...conditions))
        .orderBy(desc(contentProjects.updatedAt))
        .limit(parsed.data.pageSize)
        .offset(offset),
      tx
        .select({ count: sql<number>`count(*)::int` })
        .from(contentProjects)
        .where(and(...conditions)),
    ]);

    return {
      items,
      meta: buildPaginationMeta(
        parsed.data.page,
        parsed.data.pageSize,
        countRows[0]?.count ?? 0
      ),
    };
  });
}

export async function getContentProject(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const contentId = contentIdParamSchema.parse(rawContentId);
  await requireManagedProfessional(ctx, profId, db);
  if (ctx.organization.status !== "active") {
    throw new ForbiddenError("Organization is not active");
  }
  const { assertFeatureEntitled } = await import(
    "@/modules/platform-admin/entitlements.service"
  );
  await assertFeatureEntitled(ctx.organization.id, "content_studio", db);
  await assertFeatureEntitled(ctx.organization.id, "ai_brand_twin", db);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [project] = await tx
      .select()
      .from(contentProjects)
      .where(
        and(
          eq(contentProjects.organizationId, ctx.organization.id),
          eq(contentProjects.professionalId, profId),
          eq(contentProjects.id, contentId)
        )
      )
      .limit(1);

    if (!project) {
      throw new NotFoundError("Content project not found");
    }

    let currentVersion: ContentVersionRecord | null = null;
    if (project.currentVersionId) {
      const [ver] = await tx
        .select()
        .from(contentVersions)
        .where(
          and(
            eq(contentVersions.organizationId, ctx.organization.id),
            eq(contentVersions.id, project.currentVersionId)
          )
        )
        .limit(1);
      currentVersion = ver ?? null;
    }

    return { project, currentVersion };
  });
}

export async function listContentVersions(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const contentId = contentIdParamSchema.parse(rawContentId);
  await requireManagedProfessional(ctx, profId, db);
  if (ctx.organization.status !== "active") {
    throw new ForbiddenError("Organization is not active");
  }
  const { assertFeatureEntitled } = await import(
    "@/modules/platform-admin/entitlements.service"
  );
  await assertFeatureEntitled(ctx.organization.id, "content_studio", db);
  await assertFeatureEntitled(ctx.organization.id, "ai_brand_twin", db);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [project] = await tx
      .select({ id: contentProjects.id })
      .from(contentProjects)
      .where(
        and(
          eq(contentProjects.organizationId, ctx.organization.id),
          eq(contentProjects.professionalId, profId),
          eq(contentProjects.id, contentId)
        )
      )
      .limit(1);

    if (!project) {
      throw new NotFoundError("Content project not found");
    }

    return tx
      .select()
      .from(contentVersions)
      .where(
        and(
          eq(contentVersions.organizationId, ctx.organization.id),
          eq(contentVersions.contentProjectId, contentId)
        )
      )
      .orderBy(desc(contentVersions.versionNumber));
  });
}

export async function updateContentProjectDraft(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const contentId = contentIdParamSchema.parse(rawContentId);
  const parsed = updateContentProjectSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  await requireManagedProfessional(ctx, profId, db);
  if (ctx.organization.status !== "active") {
    throw new ForbiddenError("Organization is not active");
  }
  const { assertFeatureEntitled } = await import(
    "@/modules/platform-admin/entitlements.service"
  );
  await assertFeatureEntitled(ctx.organization.id, "content_studio", db);
  await assertFeatureEntitled(ctx.organization.id, "ai_brand_twin", db);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [existing] = await tx
      .select()
      .from(contentProjects)
      .where(
        and(
          eq(contentProjects.organizationId, ctx.organization.id),
          eq(contentProjects.professionalId, profId),
          eq(contentProjects.id, contentId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Content project not found");
    }
    if (existing.status === "archived") {
      throw new ConflictError("Archived content project cannot be edited");
    }
    if (existing.status === "generating") {
      throw new ConflictError("Content generation is currently in progress");
    }

    let currentVersion: ContentVersionRecord | null = null;
    if (existing.currentVersionId) {
      const [ver] = await tx
        .select()
        .from(contentVersions)
        .where(eq(contentVersions.id, existing.currentVersionId))
        .limit(1);
      currentVersion = ver ?? null;
    }

    const currentRevision = currentVersion?.revision ?? 1;
    if (currentRevision !== parsed.data.expectedRevision) {
      throw new ConflictError(
        "Content version has been modified concurrently; refresh and retry"
      );
    }

    const prevPayload = extractPayloadStrings(
      (currentVersion?.contentPayload ?? {}) as Record<string, unknown>
    );
    const now = new Date();
    let newVersion: ContentVersionRecord | null = currentVersion;

    if (
      parsed.data.bodyText !== undefined ||
      parsed.data.callToAction !== undefined ||
      parsed.data.topic !== undefined ||
      parsed.data.audience !== undefined
    ) {
      const latestVerRows = await tx
        .select({ versionNumber: contentVersions.versionNumber })
        .from(contentVersions)
        .where(eq(contentVersions.contentProjectId, existing.id))
        .orderBy(desc(contentVersions.versionNumber))
        .limit(1);

      const nextVerNum = (latestVerRows[0]?.versionNumber ?? 0) + 1;
      const bodyText = parsed.data.bodyText ?? prevPayload.bodyText;
      if (!bodyText.trim()) {
        throw new ValidationError("bodyText cannot be empty when creating a version");
      }

      const safety = evaluateContentDraftSafety({
        title: parsed.data.title ?? existing.title,
        bodyText,
        disclosuresAppliedCount: prevPayload.disclosuresApplied.length,
      });

      const contentPayload: Record<string, unknown> = {
        title: parsed.data.title ?? existing.title,
        topic: parsed.data.topic ?? (prevPayload.topic || existing.title),
        audience:
          parsed.data.audience !== undefined
            ? parsed.data.audience
            : prevPayload.audience,
        bodyText,
        callToAction:
          parsed.data.callToAction !== undefined
            ? parsed.data.callToAction
            : prevPayload.callToAction,
        disclosuresApplied: prevPayload.disclosuresApplied,
        citations: prevPayload.citations,
        changeSummary: parsed.data.changeSummary ?? "Manual draft edit",
      };

      const contentHash = computeBrandContentHash({
        schemaVersion: 1,
        profileData: contentPayload,
        brandPreferences: {},
        communicationPreferences: {},
      });

      const [insertedVer] = await tx
        .insert(contentVersions)
        .values({
          organizationId: ctx.organization.id,
          professionalId: profId,
          contentProjectId: existing.id,
          versionNumber: nextVerNum,
          revision: currentRevision + 1,
          parentVersionId: currentVersion?.id ?? null,
          sourceType: "manually_edited",
          contentPayload,
          contentHash,
          provenance: currentVersion?.provenance ?? {},
          safetyFlags: safety.flags.map((f) => f.code),
          createdBy: ctx.user.id,
          createdAt: now,
        })
        .returning();

      newVersion = insertedVer!;
    }

    let nextStatus = existing.status;
    if (parsed.data.advanceToComplianceReview) {
      if (!newVersion) {
        throw new UnprocessableEntityError(
          "Cannot advance empty project to compliance review"
        );
      }
      const latestPayload = extractPayloadStrings(
        newVersion.contentPayload as Record<string, unknown>
      );
      const safety = evaluateContentDraftSafety({
        title: latestPayload.title || existing.title,
        bodyText: latestPayload.bodyText,
        disclosuresAppliedCount: latestPayload.disclosuresApplied.length,
      });
      if (!safety.safeToAdvanceToReview) {
        throw new UnprocessableEntityError(
          `Content failed safety checks: ${safety.blockingReasons.join("; ")}`
        );
      }
      nextStatus = "ready_for_compliance_review";
    }

    const [updated] = await tx
      .update(contentProjects)
      .set({
        title: parsed.data.title ?? existing.title,
        targetChannel: parsed.data.targetChannel ?? existing.targetChannel,
        language: parsed.data.language ?? existing.language,
        currentVersionId: newVersion?.id ?? existing.currentVersionId,
        status: nextStatus,
        updatedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(eq(contentProjects.id, existing.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "content_updated",
      resourceType: "content_project",
      resourceId: updated!.id,
      metadata: {
        versionId: newVersion?.id ?? null,
        status: updated!.status,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "content.updated",
      aggregateType: "content_project",
      aggregateId: updated!.id,
      actorUserId: ctx.user.id,
      payload: {
        contentProjectId: updated!.id,
        versionId: newVersion?.id ?? null,
        status: updated!.status,
      },
    });

    return { project: updated!, currentVersion: newVersion };
  });
}

export async function generateContentWithBrandTwin(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  rawBody: unknown,
  deps: ContentGenerationDeps = {},
  options: { isRegeneration?: boolean } = {}
) {
  const env = getEnv();
  if (!env.CONTENT_GENERATION_ENABLED) {
    throw new UnprocessableEntityError("Content generation is currently disabled");
  }

  const db = deps.db ?? getDb();
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const contentId = contentIdParamSchema.parse(rawContentId);
  const schema = options.isRegeneration
    ? regenerateContentSchema
    : generateContentSchema;
  const parsed = schema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  await requireManagedProfessional(ctx, profId, db);
  if (ctx.organization.status !== "active") {
    throw new ForbiddenError("Organization is not active");
  }
  const { assertFeatureEntitled } = await import(
    "@/modules/platform-admin/entitlements.service"
  );
  await assertFeatureEntitled(ctx.organization.id, "content_studio", db);
  await assertFeatureEntitled(ctx.organization.id, "ai_brand_twin", db);

  // Phase 1: Acquire generation run lease & transition project to generating
  const lease = await withTenantContext(db, ctx.organization.id, async (tx) => {
    const [project] = await tx
      .select()
      .from(contentProjects)
      .where(
        and(
          eq(contentProjects.organizationId, ctx.organization.id),
          eq(contentProjects.professionalId, profId),
          eq(contentProjects.id, contentId)
        )
      )
      .limit(1);

    if (!project) {
      throw new NotFoundError("Content project not found");
    }
    if (project.status === "archived") {
      throw new ConflictError("Cannot generate content for an archived project");
    }
    if (project.status === "generating") {
      throw new ConflictError("A generation run is already active for this project");
    }

    const now = new Date();
    const activeRuns = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(contentGenerationRuns)
      .where(
        and(
          eq(contentGenerationRuns.organizationId, ctx.organization.id),
          eq(contentGenerationRuns.status, "processing"),
          gt(contentGenerationRuns.leaseExpiresAt, now)
        )
      );

    if ((activeRuns[0]?.count ?? 0) >= env.CONTENT_MAX_CONCURRENT_RUNS_PER_ORG) {
      throw new ConflictError(
        "Organization concurrent content generation limit reached; retry shortly"
      );
    }

    let existingPayload: Record<string, unknown> = {};
    let currentRevision = 1;
    if (project.currentVersionId) {
      const [ver] = await tx
        .select()
        .from(contentVersions)
        .where(eq(contentVersions.id, project.currentVersionId))
        .limit(1);
      if (ver) {
        existingPayload = ver.contentPayload;
        currentRevision = ver.revision;
      }
    }

    const explicitParentVersionId =
      options.isRegeneration &&
      "parentVersionId" in parsed.data &&
      typeof parsed.data.parentVersionId === "string"
        ? parsed.data.parentVersionId
        : null;
    const parentVersionId: string | null =
      explicitParentVersionId ?? project.currentVersionId ?? null;

    const idempotencyKey =
      parsed.data.idempotencyKey ??
      `gen_${Date.now()}_${randomBytes(6).toString("hex")}`;
    const requestFingerprint = createHash("sha256")
      .update(
        JSON.stringify({
          projectId: project.id,
          topic: parsed.data.topic ?? project.title,
          templateIdOrKey: parsed.data.templateIdOrKey ?? null,
          isRegeneration: Boolean(options.isRegeneration),
        })
      )
      .digest("hex");

    const leaseExpiresAt = new Date(
      now.getTime() + env.CONTENT_GENERATION_TIMEOUT_MS + 10_000
    );

    const [run] = await tx
      .insert(contentGenerationRuns)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        contentProjectId: project.id,
        idempotencyKey,
        requestFingerprint,
        status: "processing",
        leaseToken: randomBytes(16).toString("hex"),
        leaseExpiresAt,
        provider: "anthropic",
        modelName: env.ANTHROPIC_DEFAULT_MODEL,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await tx
      .update(contentProjects)
      .set({
        status: "generating",
        updatedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(eq(contentProjects.id, project.id));

    return {
      project,
      run: run!,
      parentVersionId: parentVersionId ?? null,
      existingPayload,
      currentRevision,
      startedMs: Date.now(),
    };
  });

  // Phase 2: Build Brand Twin context and call AI provider OUTSIDE DB transaction
  try {
    let templatePrompt: string | null = null;
    let templateMeta: { id: string; version: number } | null = null;
    if (parsed.data.templateIdOrKey) {
      const tpl = await getContentTemplateForOrg(
        ctx.organization.id,
        parsed.data.templateIdOrKey,
        db
      );
      templateMeta = { id: tpl.id, version: tpl.version };
      const tplVars = Object.fromEntries(
        Object.entries(parsed.data.templateVariables ?? {}).map(([k, v]) => [
          k,
          String(v),
        ])
      );
      templatePrompt = renderTemplatePrompt(
        tpl.promptTemplate,
        tpl.allowedVariables,
        tplVars
      );
    }

    const prevStrings = extractPayloadStrings(lease.existingPayload);
    const effectiveTopic =
      parsed.data.topic?.trim() || prevStrings.topic || lease.project.title;
    const effectiveAudience =
      parsed.data.audience?.trim() ?? prevStrings.audience ?? null;

    const brandTwin = await buildBrandTwinContext(
      {
        organizationId: ctx.organization.id,
        professionalId: profId,
        topic: effectiveTopic,
        contentCategory: lease.project.contentType,
        channel: lease.project.targetChannel,
        language: lease.project.language,
        includeKnowledge: parsed.data.includeKnowledge,
        knowledgeQuery: parsed.data.knowledgeQuery ?? effectiveTopic,
      },
      db
    );

    if (!brandTwin.readiness.ready) {
      throw new UnprocessableEntityError(
        `AI Brand Twin is not ready: ${brandTwin.readiness.blockingIssues.join("; ")}`
      );
    }

    const promptPkg = buildBrandTwinPromptPackage({
      brandTwin,
      contentType: lease.project.contentType,
      targetChannel: lease.project.targetChannel,
      language: lease.project.language,
      topic: effectiveTopic,
      audience: effectiveAudience,
      tone: parsed.data.tone ?? null,
      templatePrompt,
      additionalInstructions: parsed.data.additionalInstructions ?? null,
    });

    const provider = deps.aiProvider ?? getAiProvider("anthropic");
    const aiResponse = await provider.generateResponse({
      model: env.ANTHROPIC_DEFAULT_MODEL,
      systemPrompt: promptPkg.systemPrompt,
      messages: [{ role: "user", content: promptPkg.userPrompt }],
      maxTokens: env.CONTENT_MAX_OUTPUT_TOKENS,
      temperature: 0.4,
      timeoutMs: env.CONTENT_GENERATION_TIMEOUT_MS,
    });

    const parsedOutput = parseAiContentPayload(
      aiResponse.rawText,
      lease.project.title
    );

    const disclosuresApplied = brandTwin.applicableDisclosures.map((d) => ({
      disclosureId: d.disclosureId,
      versionId: d.id,
      vertical: d.applicableVertical,
      title: d.title,
      disclosureText: d.disclosureText,
    }));

    const safety = evaluateContentDraftSafety({
      title: parsedOutput.title,
      bodyText: parsedOutput.body,
      disclosuresAppliedCount: disclosuresApplied.length,
    });

    const provenance = {
      brandPassportVersionId: brandTwin.trustedContext.provenance.brandPassportVersionId,
      credentialVersionIds: brandTwin.trustedContext.provenance.credentialVersionIds,
      disclosureVersionIds: brandTwin.applicableDisclosures.map((d) => d.id),
      factVersionIds: brandTwin.trustedContext.provenance.factVersionIds,
      knowledgeMode: brandTwin.knowledgeMode,
      knowledgeSourceIds: brandTwin.knowledgeChunks.map((k) => k.sourceId),
    };

    const contentPayload: Record<string, unknown> = {
      title: parsedOutput.title,
      topic: effectiveTopic,
      audience: effectiveAudience,
      bodyText: parsedOutput.body,
      callToAction: parsedOutput.callToAction,
      disclosuresApplied,
      citations: brandTwin.knowledgeCitations,
      changeSummary: options.isRegeneration
        ? "AI Brand Twin regeneration"
        : "AI Brand Twin initial generation",
    };

    const contentHash = computeBrandContentHash({
      schemaVersion: 1,
      profileData: contentPayload,
      brandPreferences: {},
      communicationPreferences: {},
    });

    // Phase 3: Persist immutable content_version + complete run in short DB transaction
    return await withTenantContext(db, ctx.organization.id, async (tx) => {
      const latestVerRows = await tx
        .select({ versionNumber: contentVersions.versionNumber })
        .from(contentVersions)
        .where(eq(contentVersions.contentProjectId, lease.project.id))
        .orderBy(desc(contentVersions.versionNumber))
        .limit(1);

      const nextVerNum = (latestVerRows[0]?.versionNumber ?? 0) + 1;
      const now = new Date();

      const resolvedTemplateId: string | null = templateMeta ? templateMeta.id : null;
      const resolvedTemplateVersion: number | null = templateMeta
        ? templateMeta.version
        : null;

      const [version] = await tx
        .insert(contentVersions)
        .values({
          organizationId: ctx.organization.id,
          professionalId: profId,
          contentProjectId: lease.project.id,
          versionNumber: nextVerNum,
          revision: lease.currentRevision + 1,
          parentVersionId: lease.parentVersionId,
          sourceType: options.isRegeneration ? "regenerated" : "ai_generated",
          contentPayload,
          contentHash,
          generationRunId: lease.run.id,
          templateId: resolvedTemplateId,
          templateVersion: resolvedTemplateVersion,
          contextFingerprint: brandTwin.trustedContext.contextFingerprint,
          provenance,
          safetyFlags: safety.flags.map((f) => f.code),
          createdBy: ctx.user.id,
          createdAt: now,
        })
        .returning();

      const nextStatus = safety.safeToAdvanceToReview
        ? "ready_for_compliance_review"
        : "draft";

      const [updatedProject] = await tx
        .update(contentProjects)
        .set({
          title: parsedOutput.title,
          currentVersionId: version!.id,
          status: nextStatus,
          updatedBy: ctx.user.id,
          updatedAt: now,
        })
        .where(eq(contentProjects.id, lease.project.id))
        .returning();

      await tx
        .update(contentGenerationRuns)
        .set({
          status: "succeeded",
          provider: provider.providerName,
          modelName: aiResponse.model,
          inputTokens: aiResponse.usage?.inputTokens ?? null,
          outputTokens: aiResponse.usage?.outputTokens ?? null,
          durationMs: Date.now() - lease.startedMs,
          updatedAt: now,
          completedAt: now,
        })
        .where(eq(contentGenerationRuns.id, lease.run.id));

      const action = options.isRegeneration
        ? "content_regenerated"
        : "content_generated";
      const eventType = options.isRegeneration
        ? "content.regenerated"
        : "content.generated";

      await recordAuditLog(tx, {
        organizationId: ctx.organization.id,
        actorUserId: ctx.user.id,
        action,
        resourceType: "content_project",
        resourceId: updatedProject!.id,
        metadata: {
          versionId: version!.id,
          generationRunId: lease.run.id,
          safeToAdvanceToReview: safety.safeToAdvanceToReview,
          status: updatedProject!.status,
        },
      });

      await publishDomainEvent(tx, {
        organizationId: ctx.organization.id,
        eventType,
        aggregateType: "content_project",
        aggregateId: updatedProject!.id,
        actorUserId: ctx.user.id,
        payload: {
          contentProjectId: updatedProject!.id,
          versionId: version!.id,
          generationRunId: lease.run.id,
          status: updatedProject!.status,
        },
      });

      return {
        project: updatedProject!,
        version: version!,
        safety,
        generationRunId: lease.run.id,
      };
    });
  } catch (err) {
    await withTenantContext(db, ctx.organization.id, async (tx) => {
      const now = new Date();
      await tx
        .update(contentGenerationRuns)
        .set({
          status: "failed",
          safeErrorCode: err instanceof Error ? err.name : "GenerationError",
          durationMs: Date.now() - lease.startedMs,
          updatedAt: now,
          completedAt: now,
        })
        .where(eq(contentGenerationRuns.id, lease.run.id));

      await tx
        .update(contentProjects)
        .set({
          status: "generation_failed",
          updatedAt: now,
        })
        .where(
          and(
            eq(contentProjects.id, lease.project.id),
            eq(contentProjects.status, "generating")
          )
        );
    });
    throw err;
  }
}

export async function duplicateContentProject(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  db: Database = getDb()
) {
  const { project, currentVersion } = await getContentProject(
    ctx,
    rawProfessionalId,
    rawContentId,
    db
  );

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const now = new Date();
    const [copy] = await tx
      .insert(contentProjects)
      .values({
        organizationId: ctx.organization.id,
        professionalId: project.professionalId,
        title: `${project.title} (Copy)`,
        contentType: project.contentType,
        targetChannel: project.targetChannel,
        language: project.language,
        status: "draft",
        createdBy: ctx.user.id,
        updatedBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    let copiedVersion: ContentVersionRecord | null = null;
    if (currentVersion) {
      const [ver] = await tx
        .insert(contentVersions)
        .values({
          organizationId: ctx.organization.id,
          professionalId: project.professionalId,
          contentProjectId: copy!.id,
          versionNumber: 1,
          revision: 1,
          parentVersionId: currentVersion.id,
          sourceType: "manually_created",
          contentPayload: {
            ...currentVersion.contentPayload,
            title: `${project.title} (Copy)`,
            changeSummary: `Duplicated from project ${project.id} v${currentVersion.versionNumber}`,
          },
          contentHash: currentVersion.contentHash,
          provenance: currentVersion.provenance,
          safetyFlags: currentVersion.safetyFlags,
          createdBy: ctx.user.id,
          createdAt: now,
        })
        .returning();
      copiedVersion = ver!;
      await tx
        .update(contentProjects)
        .set({ currentVersionId: ver!.id })
        .where(eq(contentProjects.id, copy!.id));
      copy!.currentVersionId = ver!.id;
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "content_created",
      resourceType: "content_project",
      resourceId: copy!.id,
      metadata: { duplicatedFromId: project.id },
    });

    return { project: copy!, currentVersion: copiedVersion };
  });
}

export async function archiveContentProject(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const contentId = contentIdParamSchema.parse(rawContentId);
  await requireManagedProfessional(ctx, profId, db);
  if (ctx.organization.status !== "active") {
    throw new ForbiddenError("Organization is not active");
  }
  const { assertFeatureEntitled } = await import(
    "@/modules/platform-admin/entitlements.service"
  );
  await assertFeatureEntitled(ctx.organization.id, "content_studio", db);
  await assertFeatureEntitled(ctx.organization.id, "ai_brand_twin", db);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [existing] = await tx
      .select()
      .from(contentProjects)
      .where(
        and(
          eq(contentProjects.organizationId, ctx.organization.id),
          eq(contentProjects.professionalId, profId),
          eq(contentProjects.id, contentId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Content project not found");
    }
    if (existing.status === "archived") {
      return existing;
    }

    const now = new Date();
    const [archived] = await tx
      .update(contentProjects)
      .set({
        status: "archived",
        archivedAt: now,
        updatedBy: ctx.user.id,
        updatedAt: now,
      })
      .where(eq(contentProjects.id, existing.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "content_archived",
      resourceType: "content_project",
      resourceId: archived!.id,
      metadata: { previousStatus: existing.status },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "content.archived",
      aggregateType: "content_project",
      aggregateId: archived!.id,
      actorUserId: ctx.user.id,
      payload: { contentProjectId: archived!.id },
    });

    return archived!;
  });
}

export async function exportContentDraft(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const contentId = contentIdParamSchema.parse(rawContentId);
  const parsed = exportContentQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }
  await requireManagedProfessional(ctx, profId, db);
  if (ctx.organization.status !== "active") {
    throw new ForbiddenError("Organization is not active");
  }
  const { assertFeatureEntitled } = await import(
    "@/modules/platform-admin/entitlements.service"
  );
  await assertFeatureEntitled(ctx.organization.id, "content_studio", db);
  await assertFeatureEntitled(ctx.organization.id, "ai_brand_twin", db);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [project] = await tx
      .select()
      .from(contentProjects)
      .where(
        and(
          eq(contentProjects.organizationId, ctx.organization.id),
          eq(contentProjects.professionalId, profId),
          eq(contentProjects.id, contentId)
        )
      )
      .limit(1);

    if (!project) {
      throw new NotFoundError("Content project not found");
    }

    const versionQuery = parsed.data.versionNumber
      ? and(
          eq(contentVersions.organizationId, ctx.organization.id),
          eq(contentVersions.contentProjectId, project.id),
          eq(contentVersions.versionNumber, parsed.data.versionNumber)
        )
      : project.currentVersionId
        ? and(
            eq(contentVersions.organizationId, ctx.organization.id),
            eq(contentVersions.id, project.currentVersionId)
          )
        : null;

    if (!versionQuery) {
      throw new UnprocessableEntityError("No content version available to export");
    }

    const [version] = await tx
      .select()
      .from(contentVersions)
      .where(versionQuery)
      .limit(1);

    if (!version) {
      throw new NotFoundError("Requested content version not found");
    }

    if (parsed.data.exportMode === "authorized_publication") {
      const eligibility = await assertContentPublicationEligible(
        ctx.organization.id,
        profId,
        version.id,
        project.targetChannel,
        db
      );
      if (!eligibility.eligible) {
        throw new ForbiddenError(
          eligibility.reason ??
            "Content version is not authorized for publication export"
        );
      }
    }

    const payload = extractPayloadStrings(version.contentPayload);
    const title = payload.title || project.title;
    const disclosureFooter = payload.disclosuresApplied
      .map((d) => String(d.disclosureText ?? ""))
      .filter(Boolean)
      .join("\n\n");
    const draftBanner =
      parsed.data.exportMode === "internal_draft"
        ? "[INTERNAL DRAFT — NOT AUTHORIZED FOR PUBLICATION]"
        : null;

    let exportedContent: string;
    if (parsed.data.format === "json") {
      exportedContent = JSON.stringify(
        {
          exportMode: parsed.data.exportMode,
          projectId: project.id,
          versionNumber: version.versionNumber,
          title,
          contentType: project.contentType,
          targetChannel: project.targetChannel,
          bodyText: payload.bodyText,
          callToAction: payload.callToAction,
          disclosuresApplied: payload.disclosuresApplied,
          citations: payload.citations,
        },
        null,
        2
      );
    } else if (parsed.data.format === "text") {
      exportedContent = [
        draftBanner ?? "",
        title,
        "",
        payload.bodyText,
        payload.callToAction ? `\n${payload.callToAction}` : "",
        disclosureFooter ? `\n---\nDisclosures:\n${disclosureFooter}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    } else {
      exportedContent = [
        draftBanner ? `> ${draftBanner}\n` : "",
        `# ${title}`,
        "",
        payload.bodyText,
        payload.callToAction ? `\n**${payload.callToAction}**` : "",
        disclosureFooter ? `\n---\n### Disclosures\n${disclosureFooter}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "content_updated",
      resourceType: "content_project",
      resourceId: project.id,
      metadata: {
        exportedFormat: parsed.data.format,
        versionNumber: version.versionNumber,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "content.updated",
      aggregateType: "content_project",
      aggregateId: project.id,
      actorUserId: ctx.user.id,
      payload: {
        contentProjectId: project.id,
        exportedFormat: parsed.data.format,
        versionNumber: version.versionNumber,
      },
    });

    return {
      exportMode: parsed.data.exportMode,
      format: parsed.data.format,
      versionNumber: version.versionNumber,
      content: exportedContent,
    };
  });
}

/**
 * Reusable dependency validator for future R5 Compliance Preflight & R6 Approval.
 */
export async function validateContentDependencies(
  organizationId: string,
  professionalId: string,
  contentId: string,
  db: Database = getDb()
): Promise<{ valid: boolean; issues: string[] }> {
  const issues: string[] = [];
  const [project] = await withTenantContext(db, organizationId, (tx) =>
    tx
      .select()
      .from(contentProjects)
      .where(
        and(
          eq(contentProjects.organizationId, organizationId),
          eq(contentProjects.professionalId, professionalId),
          eq(contentProjects.id, contentId)
        )
      )
      .limit(1)
  );

  if (!project) {
    return { valid: false, issues: ["Content project not found"] };
  }
  if (!project.currentVersionId) {
    issues.push("Content project has no current version");
  }
  if (project.status === "archived") {
    issues.push("Content project is archived");
  }
  return { valid: issues.length === 0, issues };
}
