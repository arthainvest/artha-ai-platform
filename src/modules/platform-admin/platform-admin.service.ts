import { and, count, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { automationRuns } from "@/db/schema/automations";
import { professionals } from "@/db/schema/brand-passport";
import {
  contentPublicationAuthorizations,
  contentReviewRequests,
} from "@/db/schema/compliance";
import { contentGenerationRuns } from "@/db/schema/content";
import { notificationDeliveries, notifications } from "@/db/schema/notifications";
import { organizations } from "@/db/schema/organizations";
import {
  platformAdministrativeActions,
  platformMemberships,
  platformReviewAssignments,
} from "@/db/schema/platform";
import { credentials, credentialVersions } from "@/db/schema/trust";
import { users } from "@/db/schema/users";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  assertPlatformReviewAssignment,
  recordPlatformAdminAction,
  withPlatformScope,
  type PlatformActorContext,
} from "./platform.auth";

export const grantPlatformRoleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["platform_admin", "platform_reviewer"]),
  reason: z.string().trim().min(5).max(500),
});

export const revokePlatformRoleSchema = z.object({
  userId: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
});

export const orgSuspensionSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export const assignPlatformReviewerSchema = z.object({
  organizationId: z.string().uuid(),
  reviewerUserId: z.string().uuid(),
  scopeType: z.enum(["credential", "content"]),
  targetId: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
});

export const platformCredentialDecisionSchema = z.object({
  organizationId: z.string().uuid(),
  decision: z.enum(["internally_approved", "rejected"]),
  reason: z.string().trim().min(5).max(1000),
});

export async function grantPlatformRole(
  actor: PlatformActorContext,
  rawBody: unknown,
  db: Database = getDb()
) {
  const parsed = grantPlatformRoleSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }
  if (parsed.data.userId === actor.user.id) {
    throw new ForbiddenError("Platform users cannot self-modify their own role");
  }

  return withPlatformScope(db, async (tx) => {
    const [targetUser] = await tx
      .select({ id: users.id, status: users.status })
      .from(users)
      .where(eq(users.id, parsed.data.userId))
      .limit(1);

    if (!targetUser || targetUser.status !== "active") {
      throw new NotFoundError("Active internal user not found");
    }

    const [existing] = await tx
      .select()
      .from(platformMemberships)
      .where(eq(platformMemberships.userId, parsed.data.userId))
      .limit(1);

    const now = new Date();
    let membership;
    if (existing) {
      const [updated] = await tx
        .update(platformMemberships)
        .set({
          role: parsed.data.role,
          status: "active",
          grantedBy: actor.user.id,
          grantReason: parsed.data.reason,
          revokedBy: null,
          revokedAt: null,
          updatedAt: now,
        })
        .where(eq(platformMemberships.id, existing.id))
        .returning();
      membership = updated!;
    } else {
      const [inserted] = await tx
        .insert(platformMemberships)
        .values({
          userId: parsed.data.userId,
          role: parsed.data.role,
          status: "active",
          grantedBy: actor.user.id,
          grantReason: parsed.data.reason,
        })
        .returning();
      membership = inserted!;
    }

    await recordPlatformAdminAction(tx, actor, {
      action: "platform_role_granted",
      targetType: "platform_membership",
      targetId: membership.id,
      reason: parsed.data.reason,
      metadata: {
        targetUserId: parsed.data.userId,
        role: parsed.data.role,
      },
    });

    return membership;
  });
}

export async function revokePlatformRole(
  actor: PlatformActorContext,
  rawBody: unknown,
  db: Database = getDb()
) {
  const parsed = revokePlatformRoleSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withPlatformScope(db, async (tx) => {
    const [target] = await tx
      .select()
      .from(platformMemberships)
      .where(eq(platformMemberships.userId, parsed.data.userId))
      .limit(1);

    if (!target || target.status !== "active") {
      throw new NotFoundError("Active platform membership not found");
    }

    if (target.role === "platform_admin") {
      const activeAdmins = await tx
        .select({ c: count() })
        .from(platformMemberships)
        .where(
          and(
            eq(platformMemberships.role, "platform_admin"),
            eq(platformMemberships.status, "active")
          )
        );
      if (Number(activeAdmins[0]?.c ?? 0) <= 1) {
        throw new ConflictError(
          "Cannot revoke the last active platform administrator"
        );
      }
    }

    const now = new Date();
    const [revoked] = await tx
      .update(platformMemberships)
      .set({
        status: "revoked",
        revokedBy: actor.user.id,
        revokedAt: now,
        updatedAt: now,
      })
      .where(eq(platformMemberships.id, target.id))
      .returning();

    await recordPlatformAdminAction(tx, actor, {
      action: "platform_role_revoked",
      targetType: "platform_membership",
      targetId: revoked!.id,
      reason: parsed.data.reason,
      metadata: { targetUserId: parsed.data.userId, previousRole: target.role },
    });

    return revoked!;
  });
}

export async function listPlatformOrganizations(
  _actor: PlatformActorContext,
  db: Database = getDb()
) {
  return db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      status: organizations.status,
      createdAt: organizations.createdAt,
      updatedAt: organizations.updatedAt,
    })
    .from(organizations)
    .orderBy(desc(organizations.createdAt))
    .limit(100);
}

export async function suspendOrRestoreOrganization(
  actor: PlatformActorContext,
  organizationId: string,
  targetStatus: "suspended" | "active",
  rawBody: unknown,
  db: Database = getDb()
) {
  const parsed = orgSuspensionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withPlatformScope(db, async (tx) => {
    const [org] = await tx
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);

    if (!org) {
      throw new NotFoundError("Organization not found");
    }

    const [updated] = await tx
      .update(organizations)
      .set({ status: targetStatus, updatedAt: new Date() })
      .where(eq(organizations.id, organizationId))
      .returning();

    const action =
      targetStatus === "suspended"
        ? "organization_suspended"
        : "organization_restored";
    const eventType =
      targetStatus === "suspended"
        ? "platform.organization_suspended"
        : "platform.organization_restored";

    await recordPlatformAdminAction(tx, actor, {
      action,
      targetType: "organization",
      targetId: organizationId,
      organizationId,
      reason: parsed.data.reason,
      metadata: { previousStatus: org.status, newStatus: targetStatus },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType,
      aggregateType: "organization",
      aggregateId: organizationId,
      actorUserId: actor.user.id,
      payload: { previousStatus: org.status, newStatus: targetStatus },
    });

    return updated!;
  });
}

export async function assignPlatformReviewer(
  actor: PlatformActorContext,
  rawBody: unknown,
  db: Database = getDb()
) {
  const parsed = assignPlatformReviewerSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withPlatformScope(db, async (tx) => {
    const [reviewer] = await tx
      .select()
      .from(platformMemberships)
      .where(
        and(
          eq(platformMemberships.userId, parsed.data.reviewerUserId),
          eq(platformMemberships.status, "active")
        )
      )
      .limit(1);

    if (!reviewer) {
      throw new UnprocessableEntityError(
        "Target user does not have an active platform membership"
      );
    }

    const [assignment] = await tx
      .insert(platformReviewAssignments)
      .values({
        organizationId: parsed.data.organizationId,
        reviewerUserId: parsed.data.reviewerUserId,
        scopeType: parsed.data.scopeType,
        targetId: parsed.data.targetId,
        status: "active",
        assignedBy: actor.user.id,
        reason: parsed.data.reason,
      })
      .returning();

    await recordPlatformAdminAction(tx, actor, {
      action: "platform_reviewer_assigned",
      targetType: "platform_review_assignment",
      targetId: assignment!.id,
      organizationId: parsed.data.organizationId,
      reason: parsed.data.reason,
      metadata: {
        reviewerUserId: parsed.data.reviewerUserId,
        scopeType: parsed.data.scopeType,
        targetId: parsed.data.targetId,
      },
    });

    return assignment!;
  });
}

export async function decidePlatformCredentialReview(
  actor: PlatformActorContext,
  credentialId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const parsed = platformCredentialDecisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  await assertPlatformReviewAssignment(
    actor,
    parsed.data.organizationId,
    "credential",
    credentialId,
    db
  );

  return withTenantContext(db, parsed.data.organizationId, async (tx) => {
    const [cred] = await tx
      .select()
      .from(credentials)
      .where(
        and(
          eq(credentials.organizationId, parsed.data.organizationId),
          eq(credentials.id, credentialId)
        )
      )
      .limit(1);

    if (!cred || !cred.currentDraftVersionId) {
      throw new NotFoundError("Credential or draft version not found");
    }

    const [ver] = await tx
      .select()
      .from(credentialVersions)
      .where(eq(credentialVersions.id, cred.currentDraftVersionId))
      .limit(1);

    if (!ver) {
      throw new NotFoundError("Credential version not found");
    }

    const now = new Date();
    const isApproved = parsed.data.decision === "internally_approved";
    const [updatedVer] = await tx
      .update(credentialVersions)
      .set({
        status: isApproved ? "approved" : "rejected",
        verificationMethod: isApproved ? "internal_manual_review" : null,
        reviewedBy: actor.user.id,
        reviewedAt: now,
        reviewReason: parsed.data.reason,
        updatedAt: now,
      })
      .where(eq(credentialVersions.id, ver.id))
      .returning();

    await tx
      .update(credentials)
      .set({
        lifecycleStatus: isApproved ? "active" : "draft",
        approvedVersionId: isApproved ? ver.id : cred.approvedVersionId,
        updatedAt: now,
      })
      .where(eq(credentials.id, cred.id));

    return updatedVer!;
  });
}

export async function getPlatformOperationalSummary(
  _actor: PlatformActorContext,
  db: Database = getDb()
) {
  const env = getEnv();
  const [
    activeOrgs,
    suspendedOrgs,
    activeProfs,
    pendingContentReviews,
    failedAutoRuns,
    pendingNotifs,
    failedDeliveries,
    failedAiGen,
  ] = await Promise.all([
    db
      .select({ c: count() })
      .from(organizations)
      .where(eq(organizations.status, "active")),
    db
      .select({ c: count() })
      .from(organizations)
      .where(eq(organizations.status, "suspended")),
    db
      .select({ c: count() })
      .from(professionals)
      .where(eq(professionals.status, "active")),
    db
      .select({ c: count() })
      .from(contentReviewRequests)
      .where(eq(contentReviewRequests.status, "submitted")),
    db
      .select({ c: count() })
      .from(automationRuns)
      .where(eq(automationRuns.status, "failed")),
    db
      .select({ c: count() })
      .from(notifications)
      .where(isNull(notifications.readAt)),
    db
      .select({ c: count() })
      .from(notificationDeliveries)
      .where(eq(notificationDeliveries.status, "failed")),
    db
      .select({ c: count() })
      .from(contentGenerationRuns)
      .where(eq(contentGenerationRuns.status, "failed")),
  ]);

  return {
    summary: {
      activeOrganizations: Number(activeOrgs[0]?.c ?? 0),
      suspendedOrganizations: Number(suspendedOrgs[0]?.c ?? 0),
      activeProfessionals: Number(activeProfs[0]?.c ?? 0),
      pendingContentReviews: Number(pendingContentReviews[0]?.c ?? 0),
      failedAutomationRuns: Number(failedAutoRuns[0]?.c ?? 0),
      unreadNotifications: Number(pendingNotifs[0]?.c ?? 0),
      failedNotificationDeliveries: Number(failedDeliveries[0]?.c ?? 0),
      failedAiGenerationRuns: Number(failedAiGen[0]?.c ?? 0),
    },
    integrationReadiness: {
      postgresql: env.DATABASE_URL ? "configured_unverified" : "not_configured",
      clerk: env.CLERK_SECRET_KEY ? "configured_unverified" : "not_configured",
      anthropic: env.ANTHROPIC_API_KEY
        ? "configured_unverified"
        : "not_configured",
      openaiEmbeddings: env.OPENAI_API_KEY
        ? "configured_unverified"
        : "not_configured",
      objectStorage: env.OBJECT_STORAGE_BUCKET
        ? "configured_unverified"
        : "not_configured",
      resendEmail: env.EMAIL_DELIVERY_ENABLED
        ? env.RESEND_API_KEY
          ? "configured_unverified"
          : "not_configured"
        : "disabled",
    },
    checkedAt: new Date().toISOString(),
  };
}

export async function retryFailedAutomationRun(
  actor: PlatformActorContext,
  organizationId: string,
  runId: string,
  reason: string,
  db: Database = getDb()
) {
  const env = getEnv();
  return withTenantContext(db, organizationId, async (tx) => {
    const [run] = await tx
      .select()
      .from(automationRuns)
      .where(
        and(
          eq(automationRuns.organizationId, organizationId),
          eq(automationRuns.id, runId)
        )
      )
      .limit(1);

    if (!run) {
      throw new NotFoundError("Automation run not found");
    }
    if (run.status !== "failed") {
      throw new ConflictError("Only failed automation runs can be retried");
    }
    if (run.attemptCount >= env.OPERATIONAL_MAX_RETRY_COUNT) {
      throw new UnprocessableEntityError("Maximum retry threshold exceeded");
    }

    const [retried] = await tx
      .update(automationRuns)
      .set({
        status: "pending",
        errorMessage: null,
      })
      .where(eq(automationRuns.id, run.id))
      .returning();

    await withPlatformScope(db, (ptx) =>
      recordPlatformAdminAction(ptx, actor, {
        action: "failed_automation_run_retried",
        targetType: "automation_run",
        targetId: run.id,
        organizationId,
        reason,
      })
    );

    return retried!;
  });
}

export async function listPlatformAuditActions(
  _actor: PlatformActorContext,
  db: Database = getDb()
) {
  return withPlatformScope(db, (tx) =>
    tx
      .select()
      .from(platformAdministrativeActions)
      .orderBy(desc(platformAdministrativeActions.createdAt))
      .limit(100)
  );
}

export { contentPublicationAuthorizations };

