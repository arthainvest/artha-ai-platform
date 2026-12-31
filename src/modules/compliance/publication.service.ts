import { and, desc, eq } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  compliancePreflightRuns,
  contentPublicationAuthorizations,
  contentReviewDecisions,
  contentReviewRequests,
} from "@/db/schema/compliance";
import { contentVersions } from "@/db/schema/content";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { contentIdParamSchema } from "@/modules/content/content.schemas";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { getTrustedProfessionalContext } from "@/modules/trust/trusted-context.service";
import {
  authIdParamSchema,
  authorizePublicationSchema,
  revokePublicationSchema,
  versionIdParamSchema,
} from "./compliance.schemas";

export type PublicationAuthorizationRecord =
  typeof contentPublicationAuthorizations.$inferSelect;

/**
 * Revalidates live trusted dependencies for a version and invalidates any
 * active authorizations if credentials, disclosures, or facts changed.
 */
export async function checkAndInvalidateContentDependencies(
  organizationId: string,
  professionalId: string,
  contentVersionId: string,
  db: Database = getDb()
): Promise<{ valid: boolean; reason: string | null }> {
  const prof = await findProfessionalById(db, organizationId, professionalId);
  if (!prof || prof.status !== "active") {
    await invalidateActiveAuthorizations(
      organizationId,
      contentVersionId,
      "Professional is inactive or suspended",
      db
    );
    return { valid: false, reason: "Professional is inactive or suspended" };
  }

  let currentFingerprint: string;
  try {
    const trusted = await getTrustedProfessionalContext(
      organizationId,
      professionalId,
      { db }
    );
    currentFingerprint = trusted.contextFingerprint;
  } catch {
    await invalidateActiveAuthorizations(
      organizationId,
      contentVersionId,
      "Trusted professional context unavailable",
      db
    );
    return { valid: false, reason: "Trusted professional context unavailable" };
  }

  const [latestApprovedDecision] = await withTenantContext(
    db,
    organizationId,
    (tx) =>
      tx
        .select()
        .from(contentReviewDecisions)
        .where(
          and(
            eq(contentReviewDecisions.organizationId, organizationId),
            eq(contentReviewDecisions.contentVersionId, contentVersionId),
            eq(contentReviewDecisions.decision, "approved")
          )
        )
        .orderBy(desc(contentReviewDecisions.createdAt))
        .limit(1)
  );

  if (!latestApprovedDecision) {
    return { valid: false, reason: "No approved review decision for this version" };
  }

  if (latestApprovedDecision.dependencyFingerprint !== currentFingerprint) {
    const reason =
      "Trusted dependencies (Brand Passport, credentials, disclosures, or facts) changed since approval";
    await invalidateActiveAuthorizations(
      organizationId,
      contentVersionId,
      reason,
      db
    );
    return { valid: false, reason };
  }

  return { valid: true, reason: null };
}

async function invalidateActiveAuthorizations(
  organizationId: string,
  contentVersionId: string,
  reason: string,
  db: Database
) {
  await withTenantContext(db, organizationId, async (tx) => {
    const now = new Date();
    const invalidated = await tx
      .update(contentPublicationAuthorizations)
      .set({
        status: "invalidated",
        invalidationReason: reason,
        updatedAt: now,
      })
      .where(
        and(
          eq(contentPublicationAuthorizations.organizationId, organizationId),
          eq(contentPublicationAuthorizations.contentVersionId, contentVersionId),
          eq(contentPublicationAuthorizations.status, "authorized")
        )
      )
      .returning();

    for (const auth of invalidated) {
      await recordAuditLog(tx, {
        organizationId,
        actorUserId: null,
        action: "compliance_approval_invalidated",
        resourceType: "content_publication_authorization",
        resourceId: auth.id,
        metadata: { contentVersionId, reason },
      });

      await publishDomainEvent(tx, {
        organizationId,
        eventType: "compliance.approval_invalidated",
        aggregateType: "content_publication_authorization",
        aggregateId: auth.id,
        payload: {
          authorizationId: auth.id,
          contentVersionId,
          reason,
        },
      });
    }
  });
}

export async function authorizeContentPublication(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawContentId: string,
  rawVersionId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const contentId = contentIdParamSchema.parse(rawContentId);
  const versionId = versionIdParamSchema.parse(rawVersionId);
  const parsed = authorizePublicationSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const depCheck = await checkAndInvalidateContentDependencies(
    ctx.organization.id,
    profId,
    versionId,
    db
  );
  if (!depCheck.valid) {
    throw new UnprocessableEntityError(
      depCheck.reason ?? "Content dependencies are invalid"
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [version] = await tx
      .select()
      .from(contentVersions)
      .where(
        and(
          eq(contentVersions.organizationId, ctx.organization.id),
          eq(contentVersions.professionalId, profId),
          eq(contentVersions.contentProjectId, contentId),
          eq(contentVersions.id, versionId)
        )
      )
      .limit(1);

    if (!version) {
      throw new NotFoundError("Content version not found");
    }

    const [reviewReq] = await tx
      .select()
      .from(contentReviewRequests)
      .where(
        and(
          eq(contentReviewRequests.organizationId, ctx.organization.id),
          eq(contentReviewRequests.contentVersionId, version.id),
          eq(contentReviewRequests.status, "approved")
        )
      )
      .orderBy(desc(contentReviewRequests.updatedAt))
      .limit(1);

    if (!reviewReq) {
      throw new ForbiddenError(
        "Exact content version must have an approved human review before authorization"
      );
    }
    if (reviewReq.targetChannel !== parsed.data.channel) {
      throw new UnprocessableEntityError(
        `Version was approved for channel "${reviewReq.targetChannel}", not "${parsed.data.channel}"`
      );
    }
    if (reviewReq.contentHash !== version.contentHash) {
      throw new ConflictError("Approved review hash does not match version hash");
    }

    const [decision] = await tx
      .select()
      .from(contentReviewDecisions)
      .where(
        and(
          eq(contentReviewDecisions.reviewRequestId, reviewReq.id),
          eq(contentReviewDecisions.decision, "approved")
        )
      )
      .orderBy(desc(contentReviewDecisions.createdAt))
      .limit(1);

    if (!decision) {
      throw new ForbiddenError("Approved review decision record missing");
    }

    const [preflight] = await tx
      .select()
      .from(compliancePreflightRuns)
      .where(eq(compliancePreflightRuns.id, reviewReq.preflightRunId))
      .limit(1);

    if (!preflight || preflight.classification === "red") {
      throw new ForbiddenError("Preflight classification blocks publication");
    }

    const existingAuth = await tx
      .select()
      .from(contentPublicationAuthorizations)
      .where(
        and(
          eq(contentPublicationAuthorizations.organizationId, ctx.organization.id),
          eq(contentPublicationAuthorizations.contentVersionId, version.id),
          eq(contentPublicationAuthorizations.channel, parsed.data.channel),
          eq(contentPublicationAuthorizations.status, "authorized")
        )
      )
      .limit(1);

    if (existingAuth[0]) {
      return existingAuth[0];
    }

    const [auth] = await tx
      .insert(contentPublicationAuthorizations)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        contentProjectId: contentId,
        contentVersionId: version.id,
        contentHash: version.contentHash,
        reviewRequestId: reviewReq.id,
        reviewDecisionId: decision.id,
        preflightRunId: preflight.id,
        channel: parsed.data.channel,
        status: "authorized",
        authorizedBy: ctx.user.id,
        expiresAt: parsed.data.expiresAt ?? null,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "compliance_publication_authorized",
      resourceType: "content_publication_authorization",
      resourceId: auth!.id,
      metadata: {
        contentVersionId: version.id,
        channel: auth!.channel,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "compliance.publication_authorized",
      aggregateType: "content_publication_authorization",
      aggregateId: auth!.id,
      actorUserId: ctx.user.id,
      payload: {
        authorizationId: auth!.id,
        contentVersionId: version.id,
        channel: auth!.channel,
      },
    });

    return auth!;
  });
}

export async function revokePublicationAuthorization(
  ctx: AuthorizedRequestContext,
  rawAuthId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const authId = authIdParamSchema.parse(rawAuthId);
  const parsed = revokePublicationSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [existing] = await tx
      .select()
      .from(contentPublicationAuthorizations)
      .where(
        and(
          eq(contentPublicationAuthorizations.organizationId, ctx.organization.id),
          eq(contentPublicationAuthorizations.id, authId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Publication authorization not found");
    }
    if (existing.status !== "authorized") {
      return existing;
    }

    const now = new Date();
    const [revoked] = await tx
      .update(contentPublicationAuthorizations)
      .set({
        status: "revoked",
        revokedBy: ctx.user.id,
        revokedAt: now,
        invalidationReason: parsed.data.reason,
        updatedAt: now,
      })
      .where(eq(contentPublicationAuthorizations.id, existing.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "compliance_publication_revoked",
      resourceType: "content_publication_authorization",
      resourceId: revoked!.id,
      metadata: {
        contentVersionId: revoked!.contentVersionId,
        reason: parsed.data.reason,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "compliance.publication_revoked",
      aggregateType: "content_publication_authorization",
      aggregateId: revoked!.id,
      actorUserId: ctx.user.id,
      payload: {
        authorizationId: revoked!.id,
        contentVersionId: revoked!.contentVersionId,
      },
    });

    return revoked!;
  });
}

/**
 * Reusable point-of-use guard for R3 Trust Page publication and R4 authorized export.
 */
export async function assertContentPublicationEligible(
  organizationId: string,
  professionalId: string,
  contentVersionId: string,
  channel: "website" | "whatsapp" | "instagram" | "messenger" | "email" | "other",
  db: Database = getDb()
): Promise<{
  eligible: boolean;
  reason: string | null;
  authorization: PublicationAuthorizationRecord | null;
}> {
  const depCheck = await checkAndInvalidateContentDependencies(
    organizationId,
    professionalId,
    contentVersionId,
    db
  );
  if (!depCheck.valid) {
    return { eligible: false, reason: depCheck.reason, authorization: null };
  }

  const [auth] = await withTenantContext(db, organizationId, (tx) =>
    tx
      .select()
      .from(contentPublicationAuthorizations)
      .where(
        and(
          eq(contentPublicationAuthorizations.organizationId, organizationId),
          eq(contentPublicationAuthorizations.professionalId, professionalId),
          eq(contentPublicationAuthorizations.contentVersionId, contentVersionId),
          eq(contentPublicationAuthorizations.channel, channel),
          eq(contentPublicationAuthorizations.status, "authorized")
        )
      )
      .limit(1)
  );

  if (!auth) {
    return {
      eligible: false,
      reason: `No active publication authorization for channel "${channel}"`,
      authorization: null,
    };
  }

  if (auth.expiresAt && auth.expiresAt.getTime() <= Date.now()) {
    return {
      eligible: false,
      reason: "Publication authorization has expired",
      authorization: null,
    };
  }

  return { eligible: true, reason: null, authorization: auth };
}

