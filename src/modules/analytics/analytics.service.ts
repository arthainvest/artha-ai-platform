import { and, count, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  analyticsEvents,
  analyticsSessions,
  attributionTouches,
  campaignLinks,
} from "@/db/schema/analytics";
import { appointments } from "@/db/schema/appointments";
import {
  contentPublicationAuthorizations,
  contentReviewDecisions,
} from "@/db/schema/compliance";
import { contentVersions } from "@/db/schema/content";
import { enquirySubmissions } from "@/db/schema/enquiries";
import { leads } from "@/db/schema/leads";
import { followUpTasks } from "@/db/schema/tasks";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { hashSessionToken } from "@/modules/attribution/attribution.service";
import { resolveEligiblePublishedTrustPage } from "@/modules/enquiries/enquiry.service";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import { assertFeatureEntitled } from "@/modules/platform-admin/entitlements.service";
import {
  analyticsRangeQuerySchema,
  publicAnalyticsEventSchema,
} from "./analytics.schemas";
import {
  computePeriodComparison,
  computeRate,
  METRIC_DEFINITIONS,
  resolveDateRange,
} from "./metrics.registry";

export async function ingestPublicAnalyticsEvent(
  rawSlug: string,
  rawBody: unknown,
  db?: Database
) {
  const env = getEnv();
  if (!env.ANALYTICS_ENABLED) {
    throw new UnprocessableEntityError("Analytics ingestion is disabled");
  }

  const parsed = publicAnalyticsEventSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const database = db ?? getDb();
  const target = await resolveEligiblePublishedTrustPage(rawSlug, database);
  const now = new Date();
  const occurredAt = parsed.data.occurredAt ?? now;

  return withTenantContext(database, target.page.organizationId, async (tx) => {
    if (parsed.data.idempotencyKey) {
      const existing = await tx
        .select({ id: analyticsEvents.id })
        .from(analyticsEvents)
        .where(
          and(
            eq(analyticsEvents.organizationId, target.page.organizationId),
            eq(analyticsEvents.idempotencyKey, parsed.data.idempotencyKey)
          )
        )
        .limit(1);
      if (existing[0]) {
        return { eventId: existing[0].id, deduplicated: true };
      }
    }

    let campaignId: string | null = null;
    let campaignLinkId: string | null = null;
    let contentVersionId: string | null = null;
    let touchSource =
      parsed.data.eventType === "qr_link.visited"
        ? "qr_link"
        : parsed.data.eventType === "whatsapp_cta.clicked"
          ? "whatsapp_cta"
          : "direct_or_unknown";

    if (parsed.data.campaignShortCode) {
      const [link] = await tx
        .select()
        .from(campaignLinks)
        .where(
          and(
            eq(campaignLinks.organizationId, target.page.organizationId),
            eq(campaignLinks.professionalId, target.page.professionalId),
            eq(campaignLinks.shortCode, parsed.data.campaignShortCode),
            eq(campaignLinks.isActive, true)
          )
        )
        .limit(1);
      if (link) {
        campaignId = link.campaignId;
        campaignLinkId = link.id;
        contentVersionId = link.contentVersionId;
        touchSource = "tracked_campaign";
      }
    }

    let sessionId: string | null = null;
    if (
      env.ANALYTICS_ANONYMOUS_SESSIONS_ENABLED &&
      parsed.data.sessionConsentGranted &&
      parsed.data.sessionToken
    ) {
      const tokenHash = hashSessionToken(parsed.data.sessionToken);
      const expiresAt = new Date(
        now.getTime() + env.ANALYTICS_ATTRIBUTION_WINDOW_DAYS * 86_400_000
      );
      const [existingSession] = await tx
        .select()
        .from(analyticsSessions)
        .where(
          and(
            eq(analyticsSessions.organizationId, target.page.organizationId),
            eq(analyticsSessions.sessionTokenHash, tokenHash)
          )
        )
        .limit(1);

      if (existingSession) {
        sessionId = existingSession.id;
        if (touchSource !== "direct_or_unknown") {
          await tx
            .update(analyticsSessions)
            .set({
              lastTouchSource: touchSource,
              lastTouchCampaignId: campaignId ?? existingSession.lastTouchCampaignId,
              lastTouchLinkId: campaignLinkId ?? existingSession.lastTouchLinkId,
              lastTouchAt: now,
              updatedAt: now,
            })
            .where(eq(analyticsSessions.id, existingSession.id));
        }
      } else {
        const [createdSession] = await tx
          .insert(analyticsSessions)
          .values({
            organizationId: target.page.organizationId,
            professionalId: target.page.professionalId,
            sessionTokenHash: tokenHash,
            firstTouchSource: touchSource,
            firstTouchCampaignId: campaignId,
            firstTouchLinkId: campaignLinkId,
            firstTouchAt: now,
            lastTouchSource: touchSource,
            lastTouchCampaignId: campaignId,
            lastTouchLinkId: campaignLinkId,
            lastTouchAt: now,
            expiresAt,
          })
          .returning();
        sessionId = createdSession!.id;
      }
    }

    const [event] = await tx
      .insert(analyticsEvents)
      .values({
        organizationId: target.page.organizationId,
        professionalId: target.page.professionalId,
        trustPageId: target.page.id,
        trustPageVersionId: target.page.publishedVersionId,
        campaignId,
        campaignLinkId,
        contentVersionId,
        sessionId,
        eventType: parsed.data.eventType,
        sourceClass: "public_client",
        idempotencyKey: parsed.data.idempotencyKey ?? null,
        occurredAt,
        metadata: {
          ...(parsed.data.ctaType ? { ctaType: parsed.data.ctaType } : {}),
          ...(parsed.data.metadata ?? {}),
        },
      })
      .returning();

    return { eventId: event!.id, deduplicated: false };
  });
}

async function queryPeriodMetrics(
  db: Database,
  organizationId: string,
  professionalId: string | null,
  startUtc: Date,
  endUtc: Date
) {
  return withTenantContext(db, organizationId, async (tx) => {
    const profFilterEvents = professionalId
      ? [eq(analyticsEvents.professionalId, professionalId)]
      : [];
    const profFilterEnq = professionalId
      ? [eq(enquirySubmissions.professionalId, professionalId)]
      : [];
    const profFilterLeads = professionalId
      ? [eq(leads.professionalId, professionalId)]
      : [];
    const profFilterAppts = professionalId
      ? [eq(appointments.professionalId, professionalId)]
      : [];

    const [
      pageViewsRows,
      sessionsRows,
      ctaClickRows,
      waClickRows,
      enquiryRows,
      newLeadsRows,
      qualifiedLeadsRows,
      convertedLeadsRows,
      apptBookedRows,
      apptCompletedRows,
      apptNoShowRows,
      apptCancelledRows,
      contentGenRows,
      contentApprovedRows,
      contentPubAuthRows,
      tasksCompletedRows,
    ] = await Promise.all([
      tx
        .select({ c: count() })
        .from(analyticsEvents)
        .where(
          and(
            eq(analyticsEvents.organizationId, organizationId),
            ...profFilterEvents,
            eq(analyticsEvents.eventType, "trust_page.viewed"),
            gte(analyticsEvents.occurredAt, startUtc),
            lt(analyticsEvents.occurredAt, endUtc)
          )
        ),
      tx
        .select({
          c: sql<number>`count(distinct ${analyticsEvents.sessionId})::int`,
        })
        .from(analyticsEvents)
        .where(
          and(
            eq(analyticsEvents.organizationId, organizationId),
            ...profFilterEvents,
            gte(analyticsEvents.occurredAt, startUtc),
            lt(analyticsEvents.occurredAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(analyticsEvents)
        .where(
          and(
            eq(analyticsEvents.organizationId, organizationId),
            ...profFilterEvents,
            inArray(analyticsEvents.eventType, [
              "cta.clicked",
              "whatsapp_cta.clicked",
            ]),
            gte(analyticsEvents.occurredAt, startUtc),
            lt(analyticsEvents.occurredAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(analyticsEvents)
        .where(
          and(
            eq(analyticsEvents.organizationId, organizationId),
            ...profFilterEvents,
            eq(analyticsEvents.eventType, "whatsapp_cta.clicked"),
            gte(analyticsEvents.occurredAt, startUtc),
            lt(analyticsEvents.occurredAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(enquirySubmissions)
        .where(
          and(
            eq(enquirySubmissions.organizationId, organizationId),
            ...profFilterEnq,
            gte(enquirySubmissions.createdAt, startUtc),
            lt(enquirySubmissions.createdAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(leads)
        .where(
          and(
            eq(leads.organizationId, organizationId),
            ...profFilterLeads,
            gte(leads.createdAt, startUtc),
            lt(leads.createdAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(leads)
        .where(
          and(
            eq(leads.organizationId, organizationId),
            ...profFilterLeads,
            inArray(leads.status, [
              "qualified",
              "appointment_scheduled",
              "converted",
            ]),
            gte(leads.createdAt, startUtc),
            lt(leads.createdAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(leads)
        .where(
          and(
            eq(leads.organizationId, organizationId),
            ...profFilterLeads,
            eq(leads.status, "converted"),
            gte(leads.createdAt, startUtc),
            lt(leads.createdAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(appointments)
        .where(
          and(
            eq(appointments.organizationId, organizationId),
            ...profFilterAppts,
            gte(appointments.createdAt, startUtc),
            lt(appointments.createdAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(appointments)
        .where(
          and(
            eq(appointments.organizationId, organizationId),
            ...profFilterAppts,
            eq(appointments.status, "completed"),
            gte(appointments.startsAt, startUtc),
            lt(appointments.startsAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(appointments)
        .where(
          and(
            eq(appointments.organizationId, organizationId),
            ...profFilterAppts,
            eq(appointments.status, "no_show"),
            gte(appointments.startsAt, startUtc),
            lt(appointments.startsAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(appointments)
        .where(
          and(
            eq(appointments.organizationId, organizationId),
            ...profFilterAppts,
            eq(appointments.status, "cancelled"),
            gte(appointments.updatedAt, startUtc),
            lt(appointments.updatedAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(contentVersions)
        .where(
          and(
            eq(contentVersions.organizationId, organizationId),
            ...(professionalId
              ? [eq(contentVersions.professionalId, professionalId)]
              : []),
            inArray(contentVersions.sourceType, ["ai_generated", "regenerated"]),
            gte(contentVersions.createdAt, startUtc),
            lt(contentVersions.createdAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(contentReviewDecisions)
        .where(
          and(
            eq(contentReviewDecisions.organizationId, organizationId),
            eq(contentReviewDecisions.decision, "approved"),
            gte(contentReviewDecisions.createdAt, startUtc),
            lt(contentReviewDecisions.createdAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(contentPublicationAuthorizations)
        .where(
          and(
            eq(contentPublicationAuthorizations.organizationId, organizationId),
            ...(professionalId
              ? [
                  eq(
                    contentPublicationAuthorizations.professionalId,
                    professionalId
                  ),
                ]
              : []),
            eq(contentPublicationAuthorizations.status, "authorized"),
            gte(contentPublicationAuthorizations.authorizedAt, startUtc),
            lt(contentPublicationAuthorizations.authorizedAt, endUtc)
          )
        ),
      tx
        .select({ c: count() })
        .from(followUpTasks)
        .where(
          and(
            eq(followUpTasks.organizationId, organizationId),
            eq(followUpTasks.status, "completed"),
            gte(followUpTasks.completedAt, startUtc),
            lt(followUpTasks.completedAt, endUtc)
          )
        ),
    ]);

    return {
      pageViews: Number(pageViewsRows[0]?.c ?? 0),
      measuredSessions: Number(sessionsRows[0]?.c ?? 0),
      ctaClicks: Number(ctaClickRows[0]?.c ?? 0),
      whatsappCtaClicks: Number(waClickRows[0]?.c ?? 0),
      enquiriesReceived: Number(enquiryRows[0]?.c ?? 0),
      newLeads: Number(newLeadsRows[0]?.c ?? 0),
      qualifiedLeads: Number(qualifiedLeadsRows[0]?.c ?? 0),
      convertedLeads: Number(convertedLeadsRows[0]?.c ?? 0),
      appointmentsBooked: Number(apptBookedRows[0]?.c ?? 0),
      appointmentsCompleted: Number(apptCompletedRows[0]?.c ?? 0),
      appointmentsNoShow: Number(apptNoShowRows[0]?.c ?? 0),
      appointmentsCancelled: Number(apptCancelledRows[0]?.c ?? 0),
      contentGenerated: Number(contentGenRows[0]?.c ?? 0),
      contentApproved: Number(contentApprovedRows[0]?.c ?? 0),
      contentAuthorizedForPublication: Number(contentPubAuthRows[0]?.c ?? 0),
      followUpTasksCompleted: Number(tasksCompletedRows[0]?.c ?? 0),
    };
  });
}

export async function getProfessionalGrowthDashboard(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = analyticsRangeQuerySchema.safeParse(rawQuery ?? {});
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);
  await assertFeatureEntitled(ctx.organization.id, "growth_analytics", db);

  const range = resolveDateRange(parsed.data);
  const current = await queryPeriodMetrics(
    db,
    ctx.organization.id,
    profId,
    range.startUtc,
    range.endUtc
  );
  const previous = parsed.data.comparePrevious
    ? await queryPeriodMetrics(
        db,
        ctx.organization.id,
        profId,
        range.prevStartUtc,
        range.prevEndUtc
      )
    : null;

  const attributionBreakdown = await withTenantContext(
    db,
    ctx.organization.id,
    (tx) =>
      tx
        .select({
          model: attributionTouches.model,
          sourceClassification: attributionTouches.sourceClassification,
          count: count(),
        })
        .from(attributionTouches)
        .where(
          and(
            eq(attributionTouches.organizationId, ctx.organization.id),
            eq(attributionTouches.professionalId, profId),
            gte(attributionTouches.createdAt, range.startUtc),
            lt(attributionTouches.createdAt, range.endUtc)
          )
        )
        .groupBy(
          attributionTouches.model,
          attributionTouches.sourceClassification
        )
        .orderBy(desc(count()))
  );

  return {
    period: {
      preset: parsed.data.preset,
      timezone: parsed.data.timezone,
      startUtc: range.startUtc.toISOString(),
      endUtc: range.endUtc.toISOString(),
      isPartialPeriod: range.isPartialPeriod,
    },
    overview: current,
    conversionRates: {
      leadQualificationRate: computeRate(
        current.qualifiedLeads,
        current.newLeads
      ),
      leadConversionRate: computeRate(current.convertedLeads, current.newLeads),
      appointmentCompletionRate: computeRate(
        current.appointmentsCompleted,
        current.appointmentsCompleted + current.appointmentsNoShow
      ),
    },
    comparison: previous
      ? {
          enquiriesReceived: computePeriodComparison(
            current.enquiriesReceived,
            previous.enquiriesReceived
          ),
          newLeads: computePeriodComparison(current.newLeads, previous.newLeads),
          appointmentsBooked: computePeriodComparison(
            current.appointmentsBooked,
            previous.appointmentsBooked
          ),
          convertedLeads: computePeriodComparison(
            current.convertedLeads,
            previous.convertedLeads
          ),
        }
      : null,
    attributionBreakdown,
    unavailableMetrics: [
      "social_impressions",
      "social_likes_and_shares",
      "revenue_or_aum_estimates",
    ],
    metricDefinitions: METRIC_DEFINITIONS,
    dataFreshnessAt: new Date().toISOString(),
    measurementLimitations: [
      "Measured sessions require anonymous session consent and are not equivalent to unique people.",
      "WhatsApp CTA clicks record link clicks only and do not verify messages sent.",
      "External social platform reach and financial transaction values are not measured.",
    ],
  };
}

export async function getOrganizationGrowthSummary(
  ctx: AuthorizedRequestContext,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const parsed = analyticsRangeQuerySchema.safeParse(rawQuery ?? {});
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }
  const range = resolveDateRange(parsed.data);
  const overview = await queryPeriodMetrics(
    db,
    ctx.organization.id,
    null,
    range.startUtc,
    range.endUtc
  );
  return {
    organizationId: ctx.organization.id,
    period: {
      startUtc: range.startUtc.toISOString(),
      endUtc: range.endUtc.toISOString(),
      timezone: parsed.data.timezone,
      isPartialPeriod: range.isPartialPeriod,
    },
    overview,
    dataFreshnessAt: new Date().toISOString(),
  };
}

