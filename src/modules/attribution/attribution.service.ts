import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  analyticsEvents,
  analyticsSessions,
  attributionTouches,
  campaignLinks,
  campaigns,
} from "@/db/schema/analytics";
import { trustPages } from "@/db/schema/trust-pages";
import { recordAuditLog, type DbExecutor } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import {
  campaignIdParamSchema,
  createCampaignLinkSchema,
  createCampaignSchema,
  updateCampaignSchema,
} from "@/modules/analytics/analytics.schemas";

export type CampaignRecord = typeof campaigns.$inferSelect;
export type CampaignLinkRecord = typeof campaignLinks.$inferSelect;

export function hashSessionToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export async function createCampaign(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createCampaignSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [campaign] = await tx
      .insert(campaigns)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        ...parsed.data,
        status: "draft",
        createdBy: ctx.user.id,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "campaign_created",
      resourceType: "campaign",
      resourceId: campaign!.id,
      metadata: { professionalId: profId, channel: campaign!.channel },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "campaign.created",
      aggregateType: "campaign",
      aggregateId: campaign!.id,
      actorUserId: ctx.user.id,
      payload: { campaignId: campaign!.id, professionalId: profId },
    });

    return campaign!;
  });
}

export async function updateCampaign(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCampaignId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const campaignId = campaignIdParamSchema.parse(rawCampaignId);
  const parsed = updateCampaignSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [existing] = await tx
      .select()
      .from(campaigns)
      .where(
        and(
          eq(campaigns.organizationId, ctx.organization.id),
          eq(campaigns.professionalId, profId),
          eq(campaigns.id, campaignId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Campaign not found");
    }

    const [updated] = await tx
      .update(campaigns)
      .set({
        ...parsed.data,
        updatedAt: new Date(),
      })
      .where(eq(campaigns.id, existing.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "campaign_updated",
      resourceType: "campaign",
      resourceId: updated!.id,
      metadata: { status: updated!.status },
    });

    return updated!;
  });
}

export async function listCampaigns(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  return withTenantContext(db, ctx.organization.id, (tx) =>
    tx
      .select()
      .from(campaigns)
      .where(
        and(
          eq(campaigns.organizationId, ctx.organization.id),
          eq(campaigns.professionalId, profId)
        )
      )
      .orderBy(desc(campaigns.createdAt))
  );
}

export async function createCampaignLink(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCampaignId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const campaignId = campaignIdParamSchema.parse(rawCampaignId);
  const parsed = createCampaignLinkSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [campaign] = await tx
      .select()
      .from(campaigns)
      .where(
        and(
          eq(campaigns.organizationId, ctx.organization.id),
          eq(campaigns.professionalId, profId),
          eq(campaigns.id, campaignId)
        )
      )
      .limit(1);

    if (!campaign) {
      throw new NotFoundError("Campaign not found");
    }

    const shortCode = `cmp_${randomBytes(6).toString("base64url")}`;
    const [link] = await tx
      .insert(campaignLinks)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        campaignId: campaign.id,
        shortCode,
        ...parsed.data,
        createdBy: ctx.user.id,
      })
      .returning();

    return link!;
  });
}

/**
 * Resolves an opaque tracked campaign link server-side to an approved internal
 * Trust Page destination (never an arbitrary client URL, preventing open redirects).
 */
export async function resolveTrackedCampaignLink(
  shortCode: string,
  db?: Database
): Promise<{
  redirectPath: string;
  campaignId: string;
  linkId: string;
}> {
  if (!shortCode || !/^[a-zA-Z0-9_-]{4,40}$/.test(shortCode)) {
    throw new ValidationError("Invalid campaign link code");
  }
  const database = db ?? getDb();
  const [link] = await database
    .select()
    .from(campaignLinks)
    .where(
      and(
        eq(campaignLinks.shortCode, shortCode),
        eq(campaignLinks.isActive, true)
      )
    )
    .limit(1);

  if (!link) {
    throw new NotFoundError("Tracked link not found");
  }

  return withTenantContext(database, link.organizationId, async (tx) => {
    const [page] = await tx
      .select({
        id: trustPages.id,
        slug: trustPages.slug,
        publicId: trustPages.publicId,
        status: trustPages.status,
        publishedVersionId: trustPages.publishedVersionId,
      })
      .from(trustPages)
      .where(
        and(
          eq(trustPages.organizationId, link.organizationId),
          eq(trustPages.professionalId, link.professionalId),
          eq(trustPages.status, "published")
        )
      )
      .limit(1);

    if (!page) {
      throw new NotFoundError("Target Trust Page is not currently published");
    }

    await tx.insert(analyticsEvents).values({
      organizationId: link.organizationId,
      professionalId: link.professionalId,
      trustPageId: page.id,
      trustPageVersionId: page.publishedVersionId,
      campaignId: link.campaignId,
      campaignLinkId: link.id,
      contentVersionId: link.contentVersionId,
      eventType: "content.tracked_link_clicked",
      sourceClass: "server_interaction",
      metadata: { destinationType: link.destinationType },
    });

    const basePath =
      link.destinationType === "digital_identity"
        ? `/api/public/identity/${page.publicId}`
        : `/api/public/trust-pages/${page.slug}`;

    const params = new URLSearchParams();
    if (link.utmSource) params.set("utm_source", link.utmSource);
    if (link.utmMedium) params.set("utm_medium", link.utmMedium);
    if (link.utmCampaign) params.set("utm_campaign", link.utmCampaign);
    params.set("ref", link.shortCode);

    return {
      redirectPath: `${basePath}?${params.toString()}`,
      campaignId: link.campaignId,
      linkId: link.id,
    };
  });
}

/**
 * Records immutable first-touch & last-touch attribution snapshots on conversion
 * (enquiry, lead, or appointment) within the configured attribution window.
 */
export async function recordConversionAttributionTx(
  tx: DbExecutor,
  input: {
    organizationId: string;
    professionalId: string;
    subjectType: "enquiry" | "lead" | "appointment";
    subjectId: string;
    sessionToken?: string | null;
    campaignShortCode?: string | null;
    now?: Date;
  }
) {
  const env = getEnv();
  const now = input.now ?? new Date();
  const windowMs = env.ANALYTICS_ATTRIBUTION_WINDOW_DAYS * 86_400_000;

  let firstSource = "direct_or_unknown";
  let firstCampaignId: string | null = null;
  let firstLinkId: string | null = null;
  let firstContentVersionId: string | null = null;
  let firstConfidence = "direct_or_unknown";
  let firstTouchedAt = now;

  let lastSource = "direct_or_unknown";
  let lastCampaignId: string | null = null;
  let lastLinkId: string | null = null;
  let lastContentVersionId: string | null = null;
  let lastConfidence = "direct_or_unknown";
  let lastTouchedAt = now;

  if (input.sessionToken) {
    const tokenHash = hashSessionToken(input.sessionToken);
    const [session] = await tx
      .select()
      .from(analyticsSessions)
      .where(
        and(
          eq(analyticsSessions.organizationId, input.organizationId),
          eq(analyticsSessions.professionalId, input.professionalId),
          eq(analyticsSessions.sessionTokenHash, tokenHash)
        )
      )
      .limit(1);

    if (session && now.getTime() - session.firstTouchAt.getTime() <= windowMs) {
      firstSource = session.firstTouchSource;
      firstCampaignId = session.firstTouchCampaignId;
      firstLinkId = session.firstTouchLinkId;
      firstTouchedAt = session.firstTouchAt;
      firstConfidence = "session_window";
    }
    if (session && now.getTime() - session.lastTouchAt.getTime() <= windowMs) {
      lastSource = session.lastTouchSource;
      lastCampaignId = session.lastTouchCampaignId;
      lastLinkId = session.lastTouchLinkId;
      lastTouchedAt = session.lastTouchAt;
      lastConfidence = "session_window";
    }
  }

  if (input.campaignShortCode) {
    const [link] = await tx
      .select()
      .from(campaignLinks)
      .where(
        and(
          eq(campaignLinks.organizationId, input.organizationId),
          eq(campaignLinks.professionalId, input.professionalId),
          eq(campaignLinks.shortCode, input.campaignShortCode),
          eq(campaignLinks.isActive, true)
        )
      )
      .limit(1);

    if (link) {
      lastSource = "tracked_campaign";
      lastCampaignId = link.campaignId;
      lastLinkId = link.id;
      lastContentVersionId = link.contentVersionId;
      lastConfidence = "explicit_tracked_link";
      lastTouchedAt = now;

      if (firstSource === "direct_or_unknown") {
        firstSource = "tracked_campaign";
        firstCampaignId = link.campaignId;
        firstLinkId = link.id;
        firstContentVersionId = link.contentVersionId;
        firstConfidence = "explicit_tracked_link";
        firstTouchedAt = now;
      }
    }
  }

  await tx
    .insert(attributionTouches)
    .values([
      {
        organizationId: input.organizationId,
        professionalId: input.professionalId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        model: "first_touch",
        sourceClassification: firstSource,
        campaignId: firstCampaignId,
        campaignLinkId: firstLinkId,
        contentVersionId: firstContentVersionId,
        confidence: firstConfidence,
        touchedAt: firstTouchedAt,
      },
      {
        organizationId: input.organizationId,
        professionalId: input.professionalId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        model: "last_touch",
        sourceClassification: lastSource,
        campaignId: lastCampaignId,
        campaignLinkId: lastLinkId,
        contentVersionId: lastContentVersionId,
        confidence: lastConfidence,
        touchedAt: lastTouchedAt,
      },
    ])
    .onConflictDoNothing();
}

