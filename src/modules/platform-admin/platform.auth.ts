import { and, eq, sql } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import type { DbExecutor } from "@/modules/audit/audit.service";
import {
  platformAdministrativeActions,
  platformMemberships,
  platformReviewAssignments,
} from "@/db/schema/platform";
import { requireCurrentApplicationUser } from "@/lib/auth/current-user";
import {
  ForbiddenError,
  UnprocessableEntityError,
} from "@/modules/authorization/authorization.errors";
import type { SafeUser } from "@/modules/identity/identity.schemas";

export const PLATFORM_PERMISSIONS = [
  "platform:organizations_read",
  "platform:organizations_manage",
  "platform:professionals_read",
  "platform:professionals_manage",
  "platform:roles_manage",
  "platform:credential_reviews_read",
  "platform:credential_reviews_assign",
  "platform:credential_reviews_decide",
  "platform:content_reviews_read",
  "platform:content_reviews_assign",
  "platform:content_reviews_decide",
  "platform:policies_manage",
  "platform:entitlements_manage",
  "platform:automation_templates_manage",
  "platform:operations_read",
  "platform:operations_retry",
  "platform:audit_read",
] as const;

export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];
export type PlatformRole = "platform_admin" | "platform_reviewer";

export const PLATFORM_ROLE_PERMISSIONS: Readonly<
  Record<PlatformRole, ReadonlySet<PlatformPermission>>
> = {
  platform_admin: new Set(PLATFORM_PERMISSIONS),
  platform_reviewer: new Set<PlatformPermission>([
    "platform:credential_reviews_read",
    "platform:credential_reviews_decide",
    "platform:content_reviews_read",
    "platform:content_reviews_decide",
  ]),
};

export interface PlatformActorContext {
  user: SafeUser;
  role: PlatformRole;
  membershipId: string;
}

export function hasPlatformPermission(
  role: PlatformRole,
  permission: PlatformPermission
): boolean {
  return PLATFORM_ROLE_PERMISSIONS[role].has(permission);
}

/**
 * Transaction-local platform scope for RLS-protected platform tables.
 */
export async function withPlatformScope<T>(
  db: Database,
  fn: (tx: DbExecutor) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.is_platform_actor', 'true', true)`
    );
    return fn(tx);
  });
}

export async function requirePlatformActor(
  requiredPermission: PlatformPermission,
  db?: Database
): Promise<PlatformActorContext> {
  const env = getEnv();
  if (!env.PLATFORM_ADMIN_ENABLED) {
    throw new UnprocessableEntityError("Platform administration is disabled");
  }

  const database = db ?? getDb();
  const user = await requireCurrentApplicationUser(database);

  const [membership] = await withPlatformScope(database, (tx) =>
    tx
      .select()
      .from(platformMemberships)
      .where(eq(platformMemberships.userId, user.id))
      .limit(1)
  );

  if (!membership || membership.status !== "active") {
    throw new ForbiddenError("Active platform membership is required");
  }

  if (!hasPlatformPermission(membership.role, requiredPermission)) {
    throw new ForbiddenError(
      `Missing required platform permission: ${requiredPermission}`
    );
  }

  return {
    user,
    role: membership.role,
    membershipId: membership.id,
  };
}

export async function assertPlatformReviewAssignment(
  actor: PlatformActorContext,
  organizationId: string,
  scopeType: "credential" | "content",
  targetId: string,
  db: Database = getDb()
): Promise<void> {
  if (actor.role === "platform_admin") {
    return;
  }

  const [assignment] = await withPlatformScope(db, (tx) =>
    tx
      .select({ id: platformReviewAssignments.id })
      .from(platformReviewAssignments)
      .where(
        and(
          eq(platformReviewAssignments.organizationId, organizationId),
          eq(platformReviewAssignments.reviewerUserId, actor.user.id),
          eq(platformReviewAssignments.scopeType, scopeType),
          eq(platformReviewAssignments.targetId, targetId),
          eq(platformReviewAssignments.status, "active")
        )
      )
      .limit(1)
  );

  if (!assignment) {
    throw new ForbiddenError(
      "Platform reviewer is not assigned to this review target"
    );
  }
}

export async function recordPlatformAdminAction(
  tx: DbExecutor,
  actor: PlatformActorContext,
  input: {
    action: string;
    targetType: string;
    targetId: string;
    organizationId?: string | null;
    professionalId?: string | null;
    reason: string;
    metadata?: Record<string, unknown>;
  }
) {
  await tx.insert(platformAdministrativeActions).values({
    actorUserId: actor.user.id,
    actorRole: actor.role,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    organizationId: input.organizationId ?? null,
    professionalId: input.professionalId ?? null,
    reason: input.reason,
    metadata: input.metadata ?? {},
  });
}

