import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { professionals } from "@/db/schema/brand-passport";
import { consentRecords } from "@/db/schema/consent";
import { enquirySubmissions } from "@/db/schema/enquiries";
import { leadActivities, leads } from "@/db/schema/leads";
import { organizations } from "@/db/schema/organizations";
import { trustPages } from "@/db/schema/trust-pages";
import { buildPaginationMeta } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { recordConversionAttributionTx } from "@/modules/attribution/attribution.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { createInternalNotification } from "@/modules/notifications/notification.service";
import { assertFeatureEntitled } from "@/modules/platform-admin/entitlements.service";
import { normalizeAndValidateSlug } from "@/modules/trust-pages/trust-page.schemas";
import {
  normalizeEmail,
  normalizePhone,
  resolveOrCreateEnquiryContact,
} from "./contact-dedup";
import {
  enquiryIdParamSchema,
  listEnquiriesQuerySchema,
  publicEnquirySchema,
} from "./enquiry.schemas";

export type EnquirySubmissionRecord = typeof enquirySubmissions.$inferSelect;

export async function resolveEligiblePublishedTrustPage(
  rawSlug: string,
  db: Database = getDb()
) {
  const slug = normalizeAndValidateSlug(rawSlug);
  const [row] = await db
    .select({
      page: trustPages,
      profStatus: professionals.status,
      profUserId: professionals.userId,
      profDisplayName: professionals.displayName,
      orgStatus: organizations.status,
    })
    .from(trustPages)
    .innerJoin(
      professionals,
      and(
        eq(professionals.organizationId, trustPages.organizationId),
        eq(professionals.id, trustPages.professionalId)
      )
    )
    .innerJoin(organizations, eq(organizations.id, trustPages.organizationId))
    .where(eq(trustPages.slug, slug))
    .limit(1);

  if (
    !row ||
    row.page.status !== "published" ||
    !row.page.publishedVersionId ||
    row.profStatus !== "active" ||
    row.orgStatus !== "active"
  ) {
    throw new NotFoundError("Published Trust Page not found");
  }

  return row;
}

export async function submitPublicEnquiry(
  rawSlug: string,
  rawBody: unknown,
  db?: Database
) {
  const env = getEnv();
  if (!env.PUBLIC_ENQUIRIES_ENABLED) {
    throw new UnprocessableEntityError("Public enquiries are currently disabled");
  }

  const parsed = publicEnquirySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }
  if (parsed.data.honeypot && parsed.data.honeypot.trim().length > 0) {
    throw new ValidationError("Invalid submission");
  }

  const database = db ?? getDb();
  const target = await resolveEligiblePublishedTrustPage(rawSlug, database);
  await assertFeatureEntitled(
    target.page.organizationId,
    "public_enquiries",
    database
  );
  const emailNorm = normalizeEmail(parsed.data.email);
  const phoneNorm = normalizePhone(parsed.data.phone);

  return withTenantContext(database, target.page.organizationId, async (tx) => {
    if (parsed.data.idempotencyKey) {
      const existing = await tx
        .select()
        .from(enquirySubmissions)
        .where(
          and(
            eq(enquirySubmissions.organizationId, target.page.organizationId),
            eq(enquirySubmissions.trustPageId, target.page.id),
            eq(enquirySubmissions.idempotencyKey, parsed.data.idempotencyKey)
          )
        )
        .limit(1);
      if (existing[0]) {
        return {
          referenceId: existing[0].id,
          status: "received" as const,
          submittedAt: existing[0].createdAt,
        };
      }
    }

    const dedup = await resolveOrCreateEnquiryContact(tx, {
      organizationId: target.page.organizationId,
      assignedUserId: target.profUserId,
      name: parsed.data.name,
      email: emailNorm,
      phone: phoneNorm,
      source: "trust_page",
    });

    let leadId: string | null = null;
    if (dedup.contact) {
      // Reuse active lead for same contact + professional + enquiry category
      const existingLeads = await tx
        .select()
        .from(leads)
        .where(
          and(
            eq(leads.organizationId, target.page.organizationId),
            eq(leads.contactId, dedup.contact.id),
            eq(leads.professionalId, target.page.professionalId),
            eq(leads.enquiryCategory, parsed.data.enquiryCategory),
            inArray(leads.status, [
              "new",
              "contacted",
              "qualified",
              "appointment_scheduled",
              "follow_up",
            ])
          )
        )
        .orderBy(desc(leads.updatedAt))
        .limit(1);

      if (existingLeads[0]) {
        leadId = existingLeads[0].id;
      } else {
        const [newLead] = await tx
          .insert(leads)
          .values({
            organizationId: target.page.organizationId,
            contactId: dedup.contact.id,
            professionalId: target.page.professionalId,
            enquiryCategory: parsed.data.enquiryCategory,
            title: `${parsed.data.enquiryCategory.replace(/_/g, " ")} — ${parsed.data.name}`,
            description: parsed.data.message ?? null,
            status: "new",
            priority: "medium",
            source: "trust_page",
            assignedUserId: target.profUserId,
          })
          .returning();
        leadId = newLead!.id;

        await publishDomainEvent(tx, {
          organizationId: target.page.organizationId,
          eventType: "lead.created",
          aggregateType: "lead",
          aggregateId: leadId,
          payload: {
            leadId,
            professionalId: target.page.professionalId,
            source: "trust_page",
          },
        });
      }
    }

    const submissionStatus =
      dedup.outcome === "ambiguous_conflict"
        ? "ambiguous_review"
        : dedup.outcome === "matched"
          ? "matched"
          : "received";

    const [submission] = await tx
      .insert(enquirySubmissions)
      .values({
        organizationId: target.page.organizationId,
        professionalId: target.page.professionalId,
        trustPageId: target.page.id,
        trustPageVersionId: target.page.publishedVersionId,
        contactId: dedup.contact?.id ?? null,
        leadId,
        idempotencyKey: parsed.data.idempotencyKey ?? null,
        submittedName: parsed.data.name,
        normalizedEmail: emailNorm,
        normalizedPhone: phoneNorm,
        preferredContactMethod: parsed.data.preferredContactMethod,
        enquiryCategory: parsed.data.enquiryCategory,
        message: parsed.data.message ?? null,
        source: "trust_page",
        submissionStatus,
        privacyNoticeVersion: parsed.data.privacyNoticeVersion,
        marketingConsentGranted: parsed.data.marketingConsentGranted,
        attribution: parsed.data.attribution ?? {},
      })
      .returning();

    const now = new Date();
    if (dedup.contact) {
      const channel =
        parsed.data.preferredContactMethod === "whatsapp"
          ? "whatsapp"
          : parsed.data.preferredContactMethod === "email"
            ? "email"
            : "other";

      await tx.insert(consentRecords).values({
        organizationId: target.page.organizationId,
        contactId: dedup.contact.id,
        consentType: "service_communication",
        channel,
        purpose: "Respond to public Trust Page enquiry",
        status: "granted",
        consentSource: "trust_page_enquiry_form",
        consentTextVersion: parsed.data.privacyNoticeVersion,
        grantedAt: now,
      });

      if (parsed.data.marketingConsentGranted === true) {
        await tx.insert(consentRecords).values({
          organizationId: target.page.organizationId,
          contactId: dedup.contact.id,
          consentType: "marketing_communication",
          channel,
          purpose: "Educational and promotional updates",
          status: "granted",
          consentSource: "trust_page_enquiry_form",
          consentTextVersion: parsed.data.privacyNoticeVersion,
          grantedAt: now,
        });
      }
    }

    if (leadId) {
      await tx.insert(leadActivities).values({
        organizationId: target.page.organizationId,
        leadId,
        activityType: "enquiry_received",
        description: `Public enquiry received (${parsed.data.enquiryCategory})`,
        metadata: { enquiryId: submission!.id, submissionStatus },
      });
    }

    if (target.profUserId) {
      await createInternalNotification(tx, {
        organizationId: target.page.organizationId,
        recipientUserId: target.profUserId,
        notificationType: "lead_assigned",
        title: "New Trust Page Enquiry",
        body: `New ${parsed.data.enquiryCategory.replace(/_/g, " ")} enquiry received.`,
        resourceType: "enquiry_submission",
        resourceId: submission!.id,
        idempotencyKey: `notif_enquiry_${submission!.id}`,
      });
    }

    await recordAuditLog(tx, {
      organizationId: target.page.organizationId,
      actorUserId: null,
      action: "enquiry_received",
      resourceType: "enquiry_submission",
      resourceId: submission!.id,
      metadata: {
        professionalId: target.page.professionalId,
        submissionStatus,
        marketingConsentGranted: parsed.data.marketingConsentGranted,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: target.page.organizationId,
      eventType: "enquiry.received",
      aggregateType: "enquiry_submission",
      aggregateId: submission!.id,
      payload: {
        enquiryId: submission!.id,
        professionalId: target.page.professionalId,
        leadId,
        submissionStatus,
      },
    });

    await recordConversionAttributionTx(tx, {
      organizationId: target.page.organizationId,
      professionalId: target.page.professionalId,
      subjectType: "enquiry",
      subjectId: submission!.id,
      sessionToken: parsed.data.attribution?.sessionToken ?? null,
      campaignShortCode: parsed.data.attribution?.campaignShortCode ?? null,
    });

    if (leadId) {
      await recordConversionAttributionTx(tx, {
        organizationId: target.page.organizationId,
        professionalId: target.page.professionalId,
        subjectType: "lead",
        subjectId: leadId,
        sessionToken: parsed.data.attribution?.sessionToken ?? null,
        campaignShortCode: parsed.data.attribution?.campaignShortCode ?? null,
      });
    }

    return {
      referenceId: submission!.id,
      status: "received" as const,
      submittedAt: submission!.createdAt,
    };
  });
}

export async function listEnquiries(
  ctx: AuthorizedRequestContext,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const parsed = listEnquiriesQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const conditions = [
      eq(enquirySubmissions.organizationId, ctx.organization.id),
    ];
    if (parsed.data.professionalId) {
      conditions.push(
        eq(enquirySubmissions.professionalId, parsed.data.professionalId)
      );
    }
    if (parsed.data.status) {
      conditions.push(eq(enquirySubmissions.submissionStatus, parsed.data.status));
    }

    const offset = (parsed.data.page - 1) * parsed.data.pageSize;
    const [items, countRows] = await Promise.all([
      tx
        .select()
        .from(enquirySubmissions)
        .where(and(...conditions))
        .orderBy(desc(enquirySubmissions.createdAt))
        .limit(parsed.data.pageSize)
        .offset(offset),
      tx
        .select({ count: sql<number>`count(*)::int` })
        .from(enquirySubmissions)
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

export async function getEnquiryDetails(
  ctx: AuthorizedRequestContext,
  rawEnquiryId: string,
  db: Database = getDb()
) {
  const enquiryId = enquiryIdParamSchema.parse(rawEnquiryId);
  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [item] = await tx
      .select()
      .from(enquirySubmissions)
      .where(
        and(
          eq(enquirySubmissions.organizationId, ctx.organization.id),
          eq(enquirySubmissions.id, enquiryId)
        )
      )
      .limit(1);

    if (!item) {
      throw new NotFoundError("Enquiry not found");
    }
    return item;
  });
}

