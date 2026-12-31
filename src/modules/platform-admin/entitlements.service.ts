import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { organizationFeatureEntitlements } from "@/db/schema/platform";
import {
  ForbiddenError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  recordPlatformAdminAction,
  withPlatformScope,
  type PlatformActorContext,
} from "./platform.auth";

export const PLATFORM_FEATURE_KEYS = [
  "brand_passport",
  "credential_vault",
  "trust_page_publishing",
  "ai_brand_twin",
  "content_studio",
  "compliance_review",
  "public_enquiries",
  "appointment_booking",
  "growth_analytics",
  "monthly_reports",
  "automation_templates",
] as const;

export type PlatformFeatureKey = (typeof PLATFORM_FEATURE_KEYS)[number];

export const upsertEntitlementSchema = z.object({
  featureKey: z.enum(PLATFORM_FEATURE_KEYS),
  isEnabled: z.boolean(),
  usageLimit: z.number().int().min(0).max(1_000_000).nullable().optional(),
  effectiveFrom: z.coerce.date().optional(),
  effectiveTo: z.coerce.date().nullable().optional(),
  reason: z.string().trim().min(5).max(500),
});

export async function isFeatureEntitled(
  organizationId: string,
  featureKey: PlatformFeatureKey,
  db: Database = getDb()
): Promise<{ enabled: boolean; usageLimit: number | null }> {
  const [row] = await withTenantContext(db, organizationId, (tx) =>
    tx
      .select()
      .from(organizationFeatureEntitlements)
      .where(
        and(
          eq(organizationFeatureEntitlements.organizationId, organizationId),
          eq(organizationFeatureEntitlements.featureKey, featureKey)
        )
      )
      .limit(1)
  );

  if (!row) {
    return { enabled: true, usageLimit: null };
  }

  const now = Date.now();
  if (row.effectiveFrom.getTime() > now) {
    return { enabled: false, usageLimit: row.usageLimit };
  }
  if (row.effectiveTo && row.effectiveTo.getTime() <= now) {
    return { enabled: false, usageLimit: row.usageLimit };
  }

  return { enabled: row.isEnabled, usageLimit: row.usageLimit };
}

export async function assertFeatureEntitled(
  organizationId: string,
  featureKey: PlatformFeatureKey,
  db: Database = getDb()
): Promise<void> {
  const res = await isFeatureEntitled(organizationId, featureKey, db);
  if (!res.enabled) {
    throw new ForbiddenError(
      `Feature "${featureKey}" is disabled or expired for this organization`
    );
  }
}

export async function setOrganizationEntitlement(
  actor: PlatformActorContext,
  organizationId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const parsed = upsertEntitlementSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withPlatformScope(db, async (tx) => {
    const now = new Date();
    const [existing] = await tx
      .select()
      .from(organizationFeatureEntitlements)
      .where(
        and(
          eq(organizationFeatureEntitlements.organizationId, organizationId),
          eq(
            organizationFeatureEntitlements.featureKey,
            parsed.data.featureKey
          )
        )
      )
      .limit(1);

    let saved;
    if (existing) {
      const [updated] = await tx
        .update(organizationFeatureEntitlements)
        .set({
          isEnabled: parsed.data.isEnabled,
          usageLimit:
            parsed.data.usageLimit !== undefined
              ? parsed.data.usageLimit
              : existing.usageLimit,
          effectiveFrom: parsed.data.effectiveFrom ?? existing.effectiveFrom,
          effectiveTo:
            parsed.data.effectiveTo !== undefined
              ? parsed.data.effectiveTo
              : existing.effectiveTo,
          updatedBy: actor.user.id,
          reason: parsed.data.reason,
          updatedAt: now,
        })
        .where(eq(organizationFeatureEntitlements.id, existing.id))
        .returning();
      saved = updated!;
    } else {
      const [inserted] = await tx
        .insert(organizationFeatureEntitlements)
        .values({
          organizationId,
          featureKey: parsed.data.featureKey,
          isEnabled: parsed.data.isEnabled,
          usageLimit: parsed.data.usageLimit ?? null,
          effectiveFrom: parsed.data.effectiveFrom ?? now,
          effectiveTo: parsed.data.effectiveTo ?? null,
          updatedBy: actor.user.id,
          reason: parsed.data.reason,
        })
        .returning();
      saved = inserted!;
    }

    await recordPlatformAdminAction(tx, actor, {
      action: "entitlement_updated",
      targetType: "organization_feature_entitlement",
      targetId: saved.id,
      organizationId,
      reason: parsed.data.reason,
      metadata: {
        featureKey: saved.featureKey,
        isEnabled: saved.isEnabled,
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "platform.entitlement_updated",
      aggregateType: "organization_feature_entitlement",
      aggregateId: saved.id,
      actorUserId: actor.user.id,
      payload: {
        featureKey: saved.featureKey,
        isEnabled: saved.isEnabled,
      },
    });

    return saved;
  });
}

