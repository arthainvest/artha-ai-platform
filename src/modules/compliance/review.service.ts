import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  complianceFindings,
  compliancePreflightRuns,
  contentReviewDecisions,
  contentReviewRequests,
} from "@/db/schema/compliance";
import { contentProjects, contentVersions } from "@/db/schema/content";
import { buildPaginationMeta } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { hasPermission } from "@/modules/authorization/roles";
import { contentIdParamSchema } from "@/modules/content/content.schemas";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findOrganizationMembership } from "@/modules/organizations/organization.repository";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { getTrustedProfessionalContext } from "@/modules/trust/trusted-context.service";
import {
  acknowledgeFindingSchema,
  assignReviewerSchema,
  findingIdParamSchema,
  listReviewQueueQuerySchema,
  reviewDecisionSchema,
  reviewRequestIdParamSchema,
  submitReviewSchema,
  versionIdParamSchema,
} from "./compliance.schemas";

export type ContentReviewRequestRecord =
  typeof contentReviewRequests.$inferSelect;
export type ContentReviewDecisionRecord =
  typeof contentReviewDecisions.$inferSelect;

export async function submitContentForReview(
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
  const parsed = submitReviewSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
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

    const [preflight] = await tx
      .select()
      .from(compliancePreflightRuns)
      .where(
        and(
          eq(compliancePreflightRuns.organizationId, ctx.organization.id),
          eq(compliancePreflightRuns.id, parsed.data.preflightRunId),
          eq(compliancePreflightRuns.contentVersionId, version.id)
        )
      )
      .limit(1);

    if (!preflight) {
      throw new NotFoundError("Preflight run not found for this content version");
    }
    if (preflight.executionStatus !== "completed") {
      throw new UnprocessableEntityError(
        `Cannot submit review for ${preflight.executionStatus} preflight run`
      );
    }
    if (preflight.classification === "red") {
      throw new UnprocessableEntityError(
        "Content version with RED preflight classification cannot be submitted for approval"
      );
    }
    if (preflight.contentHash !== version.contentHash) {
      throw new ConflictError("Preflight run is stale for this content hash");
    }

    const existingActive = await tx
      .select({ id: contentReviewRequests.id })
      .from(contentReviewRequests)
      .where(
        and(
          eq(contentReviewRequests.organizationId, ctx.organization.id),
          eq(contentReviewRequests.contentVersionId, version.id),
          inArray(contentReviewRequests.status, ["submitted", "under_review"])
        )
      )
      .limit(1);

    if (existingActive.length > 0) {
      throw new ConflictError("An active review request already exists for this version");
    }

    const [request] = await tx
      .insert(contentReviewRequests)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        contentProjectId: contentId,
        contentVersionId: version.id,
        contentHash: version.contentHash,
        preflightRunId: preflight.id,
        submittedBy: ctx.user.id,
        status: "submitted",
        targetChannel: parsed.data.targetChannel,
        submissionNote: parsed.data.submissionNote ?? null,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "compliance_review_requested",
      resourceType: "content_review_request",
      resourceId: request!.id,
      metadata: {
        contentVersionId: version.id,
        preflightRunId: preflight.id,
        targetChannel: request!.targetChannel,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "compliance.review_requested",
      aggregateType: "content_review_request",
      aggregateId: request!.id,
      actorUserId: ctx.user.id,
      payload: {
        reviewRequestId: request!.id,
        contentVersionId: version.id,
        targetChannel: request!.targetChannel,
      },
    });

    return request!;
  });
}

export async function listReviewQueue(
  ctx: AuthorizedRequestContext,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const parsed = listReviewQueueQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const conditions = [
      eq(contentReviewRequests.organizationId, ctx.organization.id),
    ];
    if (parsed.data.status) {
      conditions.push(eq(contentReviewRequests.status, parsed.data.status));
    }

    const offset = (parsed.data.page - 1) * parsed.data.pageSize;
    const [items, countRows] = await Promise.all([
      tx
        .select()
        .from(contentReviewRequests)
        .where(and(...conditions))
        .orderBy(desc(contentReviewRequests.submittedAt))
        .limit(parsed.data.pageSize)
        .offset(offset),
      tx
        .select({ count: sql<number>`count(*)::int` })
        .from(contentReviewRequests)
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

export async function getReviewRequestDetails(
  ctx: AuthorizedRequestContext,
  rawReviewRequestId: string,
  db: Database = getDb()
) {
  const requestId = reviewRequestIdParamSchema.parse(rawReviewRequestId);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [request] = await tx
      .select()
      .from(contentReviewRequests)
      .where(
        and(
          eq(contentReviewRequests.organizationId, ctx.organization.id),
          eq(contentReviewRequests.id, requestId)
        )
      )
      .limit(1);

    if (!request) {
      throw new NotFoundError("Review request not found");
    }

    const [decisions, findings] = await Promise.all([
      tx
        .select()
        .from(contentReviewDecisions)
        .where(eq(contentReviewDecisions.reviewRequestId, request.id))
        .orderBy(desc(contentReviewDecisions.createdAt)),
      tx
        .select()
        .from(complianceFindings)
        .where(eq(complianceFindings.preflightRunId, request.preflightRunId)),
    ]);

    return { request, decisions, findings };
  });
}

export async function assignReviewer(
  ctx: AuthorizedRequestContext,
  rawReviewRequestId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const requestId = reviewRequestIdParamSchema.parse(rawReviewRequestId);
  const parsed = assignReviewerSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const membership = await findOrganizationMembership(
    db,
    ctx.organization.id,
    parsed.data.reviewerUserId
  );
  if (!membership || membership.status !== "active") {
    throw new UnprocessableEntityError(
      "Assigned reviewer must be an active member of this organization"
    );
  }
  if (!hasPermission(membership.role, "compliance:approve")) {
    throw new ForbiddenError(
      "Assigned member does not have compliance approval permission"
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [existing] = await tx
      .select()
      .from(contentReviewRequests)
      .where(
        and(
          eq(contentReviewRequests.organizationId, ctx.organization.id),
          eq(contentReviewRequests.id, requestId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Review request not found");
    }
    if (existing.submittedBy === parsed.data.reviewerUserId) {
      throw new ForbiddenError(
        "Content submitter cannot be assigned as the reviewer"
      );
    }
    if (existing.status !== "submitted" && existing.status !== "under_review") {
      throw new ConflictError("Review request is not open for assignment");
    }

    const [updated] = await tx
      .update(contentReviewRequests)
      .set({
        assignedReviewerId: parsed.data.reviewerUserId,
        status: "under_review",
        updatedAt: new Date(),
      })
      .where(eq(contentReviewRequests.id, existing.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "compliance_review_assigned",
      resourceType: "content_review_request",
      resourceId: updated!.id,
      metadata: { assignedReviewerId: parsed.data.reviewerUserId },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "compliance.review_assigned",
      aggregateType: "content_review_request",
      aggregateId: updated!.id,
      actorUserId: ctx.user.id,
      payload: {
        reviewRequestId: updated!.id,
        assignedReviewerId: parsed.data.reviewerUserId,
      },
    });

    return updated!;
  });
}

export async function acknowledgeAmberFinding(
  ctx: AuthorizedRequestContext,
  rawFindingId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const findingId = findingIdParamSchema.parse(rawFindingId);
  const parsed = acknowledgeFindingSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [finding] = await tx
      .select()
      .from(complianceFindings)
      .where(
        and(
          eq(complianceFindings.organizationId, ctx.organization.id),
          eq(complianceFindings.id, findingId)
        )
      )
      .limit(1);

    if (!finding) {
      throw new NotFoundError("Compliance finding not found");
    }
    if (finding.isBlocking || finding.severity === "blocking" || !finding.acknowledgementEligible) {
      throw new ForbiddenError(
        "Blocking or non-acknowledgeable findings cannot be acknowledged"
      );
    }

    const [updated] = await tx
      .update(complianceFindings)
      .set({
        acknowledgedBy: ctx.user.id,
        acknowledgedAt: new Date(),
        acknowledgementReason: parsed.data.reason,
      })
      .where(eq(complianceFindings.id, finding.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "compliance_warning_acknowledged",
      resourceType: "compliance_finding",
      resourceId: updated!.id,
      metadata: {
        ruleId: updated!.ruleId,
        preflightRunId: updated!.preflightRunId,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "compliance.warning_acknowledged",
      aggregateType: "compliance_finding",
      aggregateId: updated!.id,
      actorUserId: ctx.user.id,
      payload: {
        findingId: updated!.id,
        preflightRunId: updated!.preflightRunId,
      },
    });

    return updated!;
  });
}

export async function decideContentReview(
  ctx: AuthorizedRequestContext,
  rawReviewRequestId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const requestId = reviewRequestIdParamSchema.parse(rawReviewRequestId);
  const parsed = reviewDecisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [request] = await tx
      .select()
      .from(contentReviewRequests)
      .where(
        and(
          eq(contentReviewRequests.organizationId, ctx.organization.id),
          eq(contentReviewRequests.id, requestId)
        )
      )
      .limit(1);

    if (!request) {
      throw new NotFoundError("Review request not found");
    }
    if (request.status !== "submitted" && request.status !== "under_review") {
      throw new ConflictError(
        `Review request is already in terminal state: ${request.status}`
      );
    }

    const [version] = await tx
      .select()
      .from(contentVersions)
      .where(eq(contentVersions.id, request.contentVersionId))
      .limit(1);

    if (!version || version.contentHash !== request.contentHash) {
      throw new ConflictError("Content version modified or missing");
    }

    // Non-overridable anti-self-approval rule (even for organization owners)
    if (
      request.submittedBy === ctx.user.id ||
      version.createdBy === ctx.user.id
    ) {
      throw new ForbiddenError(
        "Content authors and submitters cannot self-approve their own financial content"
      );
    }

    const [preflight] = await tx
      .select()
      .from(compliancePreflightRuns)
      .where(eq(compliancePreflightRuns.id, request.preflightRunId))
      .limit(1);

    if (
      !preflight ||
      preflight.executionStatus !== "completed" ||
      preflight.contentHash !== version.contentHash
    ) {
      throw new ConflictError("Preflight evaluation is stale or incomplete");
    }

    let currentDepFingerprint = preflight.dependencyFingerprint;

    if (parsed.data.decision === "approved") {
      if (preflight.classification === "red") {
        throw new ForbiddenError("RED preflight classification cannot be approved");
      }

      const findings = await tx
        .select()
        .from(complianceFindings)
        .where(eq(complianceFindings.preflightRunId, preflight.id));

      const unackedBlockingOrWarning = findings.filter(
        (f) =>
          f.isBlocking ||
          f.severity === "blocking" ||
          (f.severity === "warning" && !f.acknowledgedAt)
      );
      if (unackedBlockingOrWarning.length > 0) {
        throw new UnprocessableEntityError(
          "All AMBER warnings must be acknowledged before approval"
        );
      }

      const prof = await findProfessionalById(
        tx,
        ctx.organization.id,
        request.professionalId
      );
      if (!prof || prof.status !== "active") {
        throw new UnprocessableEntityError("Professional must be active");
      }

      const trusted = await getTrustedProfessionalContext(
        ctx.organization.id,
        request.professionalId,
        { db }
      );
      currentDepFingerprint = trusted.contextFingerprint;
      if (currentDepFingerprint !== preflight.dependencyFingerprint) {
        throw new ConflictError(
          "Trusted dependencies changed since preflight; run fresh preflight"
        );
      }
    }

    const [updatedReq] = await tx
      .update(contentReviewRequests)
      .set({
        status: parsed.data.decision,
        assignedReviewerId: request.assignedReviewerId ?? ctx.user.id,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(contentReviewRequests.id, request.id),
          inArray(contentReviewRequests.status, ["submitted", "under_review"])
        )
      )
      .returning();

    if (!updatedReq) {
      throw new ConflictError("Concurrent review decision conflict");
    }

    const [decision] = await tx
      .insert(contentReviewDecisions)
      .values({
        organizationId: ctx.organization.id,
        reviewRequestId: request.id,
        contentVersionId: version.id,
        reviewerUserId: ctx.user.id,
        decision: parsed.data.decision,
        comment: parsed.data.comment,
        dependencyFingerprint: currentDepFingerprint,
        policyVersionIds: preflight.policyVersionIds,
      })
      .returning();

    if (parsed.data.decision === "changes_requested") {
      await tx
        .update(contentProjects)
        .set({ status: "draft", updatedAt: new Date() })
        .where(eq(contentProjects.id, request.contentProjectId));
    }

    const auditAction =
      parsed.data.decision === "approved"
        ? "compliance_content_approved"
        : parsed.data.decision === "rejected"
          ? "compliance_content_rejected"
          : "compliance_changes_requested";

    const eventType =
      parsed.data.decision === "approved"
        ? "compliance.content_approved"
        : parsed.data.decision === "rejected"
          ? "compliance.content_rejected"
          : "compliance.changes_requested";

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: auditAction,
      resourceType: "content_review_decision",
      resourceId: decision!.id,
      metadata: {
        reviewRequestId: request.id,
        contentVersionId: version.id,
        decision: parsed.data.decision,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType,
      aggregateType: "content_review_decision",
      aggregateId: decision!.id,
      actorUserId: ctx.user.id,
      payload: {
        reviewRequestId: request.id,
        decisionId: decision!.id,
        contentVersionId: version.id,
        decision: parsed.data.decision,
      },
    });

    return { request: updatedReq, decision: decision! };
  });
}

export async function withdrawReviewRequest(
  ctx: AuthorizedRequestContext,
  rawReviewRequestId: string,
  db: Database = getDb()
) {
  const requestId = reviewRequestIdParamSchema.parse(rawReviewRequestId);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [existing] = await tx
      .select()
      .from(contentReviewRequests)
      .where(
        and(
          eq(contentReviewRequests.organizationId, ctx.organization.id),
          eq(contentReviewRequests.id, requestId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Review request not found");
    }
    if (existing.submittedBy !== ctx.user.id && ctx.role !== "owner" && ctx.role !== "admin") {
      throw new ForbiddenError("Only the submitter or an admin can withdraw a review");
    }
    if (existing.status !== "submitted" && existing.status !== "under_review") {
      throw new ConflictError("Review request is no longer active");
    }

    const [updated] = await tx
      .update(contentReviewRequests)
      .set({ status: "withdrawn", updatedAt: new Date() })
      .where(eq(contentReviewRequests.id, existing.id))
      .returning();

    return updated!;
  });
}

