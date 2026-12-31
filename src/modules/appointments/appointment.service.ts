import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  appointmentManagementTokens,
  appointmentReminders,
  appointments,
  appointmentStatusHistory,
  appointmentTypes,
  availabilityExceptions,
  availabilityRules,
} from "@/db/schema/appointments";
import { consentRecords } from "@/db/schema/consent";
import { leadActivities, leads } from "@/db/schema/leads";
import { buildPaginationMeta } from "@/lib/pagination";
import { recordAuditLog, type DbExecutor } from "@/modules/audit/audit.service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { recordConversionAttributionTx } from "@/modules/attribution/attribution.service";
import {
  normalizeEmail,
  normalizePhone,
  resolveOrCreateEnquiryContact,
} from "@/modules/enquiries/contact-dedup";
import { resolveEligiblePublishedTrustPage } from "@/modules/enquiries/enquiry.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { createInternalNotification } from "@/modules/notifications/notification.service";
import { assertFeatureEntitled } from "@/modules/platform-admin/entitlements.service";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import {
  appointmentIdParamSchema,
  cancelAppointmentSchema,
  listAppointmentsQuerySchema,
  manualBookAppointmentSchema,
  publicBookAppointmentSchema,
  rescheduleAppointmentSchema,
} from "./appointment.schemas";
import { computeAvailableSlots } from "./availability.service";
import { getLocalDateParts } from "./timezone";

export type AppointmentRecord = typeof appointments.$inferSelect;

const DEFAULT_REMINDER_OFFSETS_MINUTES = [1440, 60] as const;

export function hashManagementToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

async function scheduleAppointmentRemindersTx(
  tx: DbExecutor,
  input: {
    organizationId: string;
    appointmentId: string;
    startsAt: Date;
    now: Date;
  }
) {
  const scheduled: string[] = [];
  for (const offsetMinutes of DEFAULT_REMINDER_OFFSETS_MINUTES) {
    const remindAt = new Date(
      input.startsAt.getTime() - offsetMinutes * 60_000
    );
    if (remindAt.getTime() <= input.now.getTime()) {
      continue;
    }
    const [rem] = await tx
      .insert(appointmentReminders)
      .values({
        organizationId: input.organizationId,
        appointmentId: input.appointmentId,
        appointmentVersionStartsAt: input.startsAt,
        offsetMinutes,
        remindAt,
        status: "pending",
      })
      .onConflictDoNothing()
      .returning();

    if (rem) {
      scheduled.push(rem.id);
      await publishDomainEvent(tx, {
        organizationId: input.organizationId,
        eventType: "appointment.reminder_scheduled",
        aggregateType: "appointment_reminder",
        aggregateId: rem.id,
        payload: {
          appointmentId: input.appointmentId,
          offsetMinutes,
          remindAt: remindAt.toISOString(),
        },
      });
    }
  }
  return scheduled;
}

async function verifySlotWithinAvailabilityTx(
  tx: DbExecutor,
  input: {
    organizationId: string;
    professionalId: string;
    apptType: typeof appointmentTypes.$inferSelect;
    startsAt: Date;
    excludeAppointmentId?: string;
    now: Date;
  }
) {
  const [rules, exceptions, existing] = await Promise.all([
    tx
      .select()
      .from(availabilityRules)
      .where(
        and(
          eq(availabilityRules.organizationId, input.organizationId),
          eq(availabilityRules.professionalId, input.professionalId),
          eq(availabilityRules.isActive, true)
        )
      ),
    tx
      .select()
      .from(availabilityExceptions)
      .where(
        and(
          eq(availabilityExceptions.organizationId, input.organizationId),
          eq(availabilityExceptions.professionalId, input.professionalId)
        )
      ),
    tx
      .select({
        id: appointments.id,
        bufferedStartsAt: appointments.bufferedStartsAt,
        bufferedEndsAt: appointments.bufferedEndsAt,
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.organizationId, input.organizationId),
          eq(appointments.professionalId, input.professionalId),
          inArray(appointments.status, ["pending_confirmation", "confirmed"]),
          ...(input.excludeAppointmentId
            ? [ne(appointments.id, input.excludeAppointmentId)]
            : [])
        )
      ),
  ]);

  const tz = rules[0]?.timezone ?? "Asia/Kolkata";
  const localParts = getLocalDateParts(input.startsAt, tz);

  const slots = computeAvailableSlots({
    rules,
    exceptions,
    existingAppointments: existing,
    appointmentType: input.apptType,
    fromDate: localParts.dateKey,
    toDate: localParts.dateKey,
    now: input.now,
  });

  const targetIso = input.startsAt.toISOString();
  const matched = slots.find((s) => s.startsAt === targetIso);
  if (!matched) {
    throw new ConflictError("Selected appointment slot is not available");
  }

  return { timezone: matched.timezone };
}

export async function bookPublicAppointment(
  rawSlug: string,
  rawBody: unknown,
  db?: Database
) {
  const env = getEnv();
  if (!env.PUBLIC_BOOKING_ENABLED) {
    throw new UnprocessableEntityError("Public appointment booking is disabled");
  }

  const parsed = publicBookAppointmentSchema.safeParse(rawBody);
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
    "appointment_booking",
    database
  );
  const emailNorm = normalizeEmail(parsed.data.email);
  const phoneNorm = normalizePhone(parsed.data.phone);

  return withTenantContext(database, target.page.organizationId, async (tx) => {
    // Professional-scoped PostgreSQL advisory transaction lock to serialize concurrent bookings
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${target.page.professionalId}))`
    );

    if (parsed.data.idempotencyKey) {
      const existing = await tx
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.organizationId, target.page.organizationId),
            eq(appointments.professionalId, target.page.professionalId),
            eq(appointments.idempotencyKey, parsed.data.idempotencyKey)
          )
        )
        .limit(1);
      if (existing[0]) {
        return {
          appointmentId: existing[0].id,
          status: existing[0].status,
          startsAt: existing[0].startsAt,
          endsAt: existing[0].endsAt,
          timezone: existing[0].timezone,
          managementToken: null as string | null,
        };
      }
    }

    const [apptType] = await tx
      .select()
      .from(appointmentTypes)
      .where(
        and(
          eq(appointmentTypes.organizationId, target.page.organizationId),
          eq(appointmentTypes.professionalId, target.page.professionalId),
          eq(appointmentTypes.id, parsed.data.appointmentTypeId),
          eq(appointmentTypes.isActive, true),
          eq(appointmentTypes.isPublicBookable, true)
        )
      )
      .limit(1);

    if (!apptType) {
      throw new NotFoundError("Appointment type not found or not publicly bookable");
    }

    const now = new Date();
    const { timezone } = await verifySlotWithinAvailabilityTx(tx, {
      organizationId: target.page.organizationId,
      professionalId: target.page.professionalId,
      apptType,
      startsAt: parsed.data.startsAt,
      now,
    });

    const startsAt = parsed.data.startsAt;
    const endsAt = new Date(
      startsAt.getTime() + apptType.durationMinutes * 60_000
    );
    const bufferedStartsAt = new Date(
      startsAt.getTime() - apptType.bufferBeforeMinutes * 60_000
    );
    const bufferedEndsAt = new Date(
      endsAt.getTime() + apptType.bufferAfterMinutes * 60_000
    );

    const dedup = await resolveOrCreateEnquiryContact(tx, {
      organizationId: target.page.organizationId,
      assignedUserId: target.profUserId,
      name: parsed.data.name,
      email: emailNorm,
      phone: phoneNorm,
      source: "trust_page_booking",
    });
    if (!dedup.contact) {
      throw new ConflictError(
        "Contact information conflicts with an existing record; please submit an enquiry"
      );
    }

    const [newLead] = await tx
      .insert(leads)
      .values({
        organizationId: target.page.organizationId,
        contactId: dedup.contact.id,
        professionalId: target.page.professionalId,
        enquiryCategory: parsed.data.enquiryCategory,
        title: `Appointment: ${apptType.name} — ${parsed.data.name}`,
        status: "appointment_scheduled",
        priority: "high",
        source: "trust_page_booking",
        assignedUserId: target.profUserId,
      })
      .returning();

    const initialStatus = apptType.autoConfirm
      ? "confirmed"
      : "pending_confirmation";

    const [appt] = await tx
      .insert(appointments)
      .values({
        organizationId: target.page.organizationId,
        professionalId: target.page.professionalId,
        appointmentTypeId: apptType.id,
        contactId: dedup.contact.id,
        leadId: newLead!.id,
        timezone,
        startsAt,
        endsAt,
        bufferedStartsAt,
        bufferedEndsAt,
        status: initialStatus,
        bookingSource: "trust_page",
        idempotencyKey: parsed.data.idempotencyKey ?? null,
        attribution: parsed.data.attribution ?? {},
      })
      .returning();

    await tx.insert(appointmentStatusHistory).values({
      organizationId: target.page.organizationId,
      appointmentId: appt!.id,
      fromStatus: null,
      toStatus: initialStatus,
      actorType: "customer_public",
    });

    await scheduleAppointmentRemindersTx(tx, {
      organizationId: target.page.organizationId,
      appointmentId: appt!.id,
      startsAt,
      now,
    });

    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = hashManagementToken(rawToken);
    const tokenExpiresAt = new Date(
      Math.max(
        endsAt.getTime() + 24 * 3_600_000,
        now.getTime() + env.APPOINTMENT_TOKEN_EXPIRY_HOURS * 3_600_000
      )
    );
    await tx.insert(appointmentManagementTokens).values({
      organizationId: target.page.organizationId,
      appointmentId: appt!.id,
      tokenHash,
      expiresAt: tokenExpiresAt,
    });

    await tx.insert(consentRecords).values({
      organizationId: target.page.organizationId,
      contactId: dedup.contact.id,
      consentType: "service_communication",
      channel: "email",
      purpose: "Appointment confirmation and reminders",
      status: "granted",
      consentSource: "trust_page_booking_form",
      consentTextVersion: parsed.data.privacyNoticeVersion,
      grantedAt: now,
    });

    if (parsed.data.marketingConsentGranted === true) {
      await tx.insert(consentRecords).values({
        organizationId: target.page.organizationId,
        contactId: dedup.contact.id,
        consentType: "marketing_communication",
        channel: "email",
        purpose: "Educational and promotional updates",
        status: "granted",
        consentSource: "trust_page_booking_form",
        consentTextVersion: parsed.data.privacyNoticeVersion,
        grantedAt: now,
      });
    }

    await tx.insert(leadActivities).values({
      organizationId: target.page.organizationId,
      leadId: newLead!.id,
      activityType: "appointment_booked",
      description: `Appointment booked for ${startsAt.toISOString()} (${timezone})`,
      metadata: { appointmentId: appt!.id },
    });

    if (target.profUserId) {
      await createInternalNotification(tx, {
        organizationId: target.page.organizationId,
        recipientUserId: target.profUserId,
        notificationType: "lead_assigned",
        title: "New Appointment Booked",
        body: `Appointment scheduled for ${startsAt.toISOString()}.`,
        resourceType: "appointment",
        resourceId: appt!.id,
        idempotencyKey: `notif_appt_${appt!.id}`,
      });
    }

    await recordAuditLog(tx, {
      organizationId: target.page.organizationId,
      actorUserId: null,
      action: "appointment_booked",
      resourceType: "appointment",
      resourceId: appt!.id,
      metadata: {
        professionalId: target.page.professionalId,
        startsAt: startsAt.toISOString(),
        status: initialStatus,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: target.page.organizationId,
      eventType: "appointment.booked",
      aggregateType: "appointment",
      aggregateId: appt!.id,
      payload: {
        appointmentId: appt!.id,
        professionalId: target.page.professionalId,
        leadId: newLead!.id,
        startsAt: startsAt.toISOString(),
      },
    });

    await recordConversionAttributionTx(tx, {
      organizationId: target.page.organizationId,
      professionalId: target.page.professionalId,
      subjectType: "appointment",
      subjectId: appt!.id,
      sessionToken: parsed.data.attribution?.sessionToken ?? null,
      campaignShortCode: parsed.data.attribution?.campaignShortCode ?? null,
    });

    return {
      appointmentId: appt!.id,
      status: appt!.status,
      startsAt: appt!.startsAt,
      endsAt: appt!.endsAt,
      timezone: appt!.timezone,
      managementToken: rawToken,
    };
  });
}

export async function bookManualAppointment(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = manualBookAppointmentSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status !== "active") {
    throw new NotFoundError("Active professional not found");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${profId}))`);

    const [apptType] = await tx
      .select()
      .from(appointmentTypes)
      .where(
        and(
          eq(appointmentTypes.organizationId, ctx.organization.id),
          eq(appointmentTypes.professionalId, profId),
          eq(appointmentTypes.id, parsed.data.appointmentTypeId),
          eq(appointmentTypes.isActive, true)
        )
      )
      .limit(1);

    if (!apptType) {
      throw new NotFoundError("Appointment type not found");
    }

    const startsAt = parsed.data.startsAt;
    const endsAt = new Date(
      startsAt.getTime() + apptType.durationMinutes * 60_000
    );
    const bufferedStartsAt = new Date(
      startsAt.getTime() - apptType.bufferBeforeMinutes * 60_000
    );
    const bufferedEndsAt = new Date(
      endsAt.getTime() + apptType.bufferAfterMinutes * 60_000
    );

    const overlaps = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.organizationId, ctx.organization.id),
          eq(appointments.professionalId, profId),
          inArray(appointments.status, ["pending_confirmation", "confirmed"]),
          lt(appointments.bufferedStartsAt, bufferedEndsAt),
          gt(appointments.bufferedEndsAt, bufferedStartsAt)
        )
      )
      .limit(1);

    if (overlaps.length > 0) {
      throw new ConflictError("Manual booking overlaps an existing appointment");
    }

    const now = new Date();
    const [appt] = await tx
      .insert(appointments)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        appointmentTypeId: apptType.id,
        contactId: parsed.data.contactId,
        leadId: parsed.data.leadId ?? null,
        timezone: "Asia/Kolkata",
        startsAt,
        endsAt,
        bufferedStartsAt,
        bufferedEndsAt,
        status: "confirmed",
        bookingSource: "manual_internal",
        idempotencyKey: parsed.data.idempotencyKey ?? null,
        createdBy: ctx.user.id,
      })
      .returning();

    await scheduleAppointmentRemindersTx(tx, {
      organizationId: ctx.organization.id,
      appointmentId: appt!.id,
      startsAt,
      now,
    });

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "appointment_booked",
      resourceType: "appointment",
      resourceId: appt!.id,
      metadata: { professionalId: profId, bookingSource: "manual_internal" },
    });

    return appt!;
  });
}

export async function rescheduleAppointmentAtomic(
  input: {
    organizationId: string;
    appointmentId: string;
    actorUserId: string | null;
    actorType: "professional" | "customer_token";
    rawBody: unknown;
  },
  db: Database = getDb()
) {
  const appointmentId = appointmentIdParamSchema.parse(input.appointmentId);
  const parsed = rescheduleAppointmentSchema.safeParse(input.rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, input.organizationId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.organizationId, input.organizationId),
          eq(appointments.id, appointmentId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Appointment not found");
    }
    if (
      existing.status !== "confirmed" &&
      existing.status !== "pending_confirmation"
    ) {
      throw new ConflictError(
        `Cannot reschedule appointment in "${existing.status}" status`
      );
    }

    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${existing.professionalId}))`
    );

    const [apptType] = await tx
      .select()
      .from(appointmentTypes)
      .where(eq(appointmentTypes.id, existing.appointmentTypeId))
      .limit(1);
    if (!apptType) {
      throw new NotFoundError("Appointment type not found");
    }

    const now = new Date();
    const { timezone } = await verifySlotWithinAvailabilityTx(tx, {
      organizationId: input.organizationId,
      professionalId: existing.professionalId,
      apptType,
      startsAt: parsed.data.newStartsAt,
      excludeAppointmentId: existing.id,
      now,
    });

    const newStartsAt = parsed.data.newStartsAt;
    const newEndsAt = new Date(
      newStartsAt.getTime() + apptType.durationMinutes * 60_000
    );
    const newBufStartsAt = new Date(
      newStartsAt.getTime() - apptType.bufferBeforeMinutes * 60_000
    );
    const newBufEndsAt = new Date(
      newEndsAt.getTime() + apptType.bufferAfterMinutes * 60_000
    );

    const [updated] = await tx
      .update(appointments)
      .set({
        startsAt: newStartsAt,
        endsAt: newEndsAt,
        bufferedStartsAt: newBufStartsAt,
        bufferedEndsAt: newBufEndsAt,
        timezone,
        updatedAt: now,
      })
      .where(eq(appointments.id, existing.id))
      .returning();

    // Cancel obsolete reminders & schedule fresh ones atomically
    await tx
      .update(appointmentReminders)
      .set({ status: "cancelled", updatedAt: now })
      .where(
        and(
          eq(appointmentReminders.organizationId, input.organizationId),
          eq(appointmentReminders.appointmentId, existing.id),
          eq(appointmentReminders.status, "pending")
        )
      );

    await scheduleAppointmentRemindersTx(tx, {
      organizationId: input.organizationId,
      appointmentId: existing.id,
      startsAt: newStartsAt,
      now,
    });

    await tx.insert(appointmentStatusHistory).values({
      organizationId: input.organizationId,
      appointmentId: existing.id,
      fromStatus: existing.status,
      toStatus: "rescheduled",
      changedByUserId: input.actorUserId,
      actorType: input.actorType,
      reason:
        parsed.data.reason ??
        `Rescheduled from ${existing.startsAt.toISOString()} to ${newStartsAt.toISOString()}`,
    });

    await recordAuditLog(tx, {
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      action: "appointment_rescheduled",
      resourceType: "appointment",
      resourceId: existing.id,
      metadata: {
        previousStartsAt: existing.startsAt.toISOString(),
        newStartsAt: newStartsAt.toISOString(),
      },
    });

    await publishDomainEvent(tx, {
      organizationId: input.organizationId,
      eventType: "appointment.rescheduled",
      aggregateType: "appointment",
      aggregateId: existing.id,
      actorUserId: input.actorUserId ?? undefined,
      payload: {
        appointmentId: existing.id,
        newStartsAt: newStartsAt.toISOString(),
      },
    });

    return updated!;
  });
}

export async function cancelAppointment(
  input: {
    organizationId: string;
    appointmentId: string;
    actorUserId: string | null;
    actorType: "professional" | "customer_token";
    rawBody: unknown;
  },
  db: Database = getDb()
) {
  const appointmentId = appointmentIdParamSchema.parse(input.appointmentId);
  const parsed = cancelAppointmentSchema.safeParse(input.rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, input.organizationId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.organizationId, input.organizationId),
          eq(appointments.id, appointmentId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Appointment not found");
    }
    if (existing.status === "cancelled") {
      return existing;
    }
    if (existing.status === "completed" || existing.status === "no_show") {
      throw new ConflictError(`Cannot cancel "${existing.status}" appointment`);
    }

    const now = new Date();
    const [cancelled] = await tx
      .update(appointments)
      .set({
        status: "cancelled",
        cancellationReason: parsed.data.reason,
        cancelledByActorType: input.actorType,
        updatedAt: now,
      })
      .where(eq(appointments.id, existing.id))
      .returning();

    await tx
      .update(appointmentReminders)
      .set({ status: "cancelled", updatedAt: now })
      .where(
        and(
          eq(appointmentReminders.organizationId, input.organizationId),
          eq(appointmentReminders.appointmentId, existing.id),
          eq(appointmentReminders.status, "pending")
        )
      );

    await tx.insert(appointmentStatusHistory).values({
      organizationId: input.organizationId,
      appointmentId: existing.id,
      fromStatus: existing.status,
      toStatus: "cancelled",
      changedByUserId: input.actorUserId,
      actorType: input.actorType,
      reason: parsed.data.reason,
    });

    await recordAuditLog(tx, {
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      action: "appointment_cancelled",
      resourceType: "appointment",
      resourceId: existing.id,
      metadata: { actorType: input.actorType },
    });

    await publishDomainEvent(tx, {
      organizationId: input.organizationId,
      eventType: "appointment.cancelled",
      aggregateType: "appointment",
      aggregateId: existing.id,
      actorUserId: input.actorUserId ?? undefined,
      payload: {
        appointmentId: existing.id,
        actorType: input.actorType,
      },
    });

    return cancelled!;
  });
}

export async function updateAppointmentOutcome(
  ctx: AuthorizedRequestContext,
  rawAppointmentId: string,
  outcome: "completed" | "no_show" | "confirmed",
  db: Database = getDb()
) {
  const appointmentId = appointmentIdParamSchema.parse(rawAppointmentId);
  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [existing] = await tx
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.organizationId, ctx.organization.id),
          eq(appointments.id, appointmentId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Appointment not found");
    }

    const [updated] = await tx
      .update(appointments)
      .set({ status: outcome, updatedAt: new Date() })
      .where(eq(appointments.id, existing.id))
      .returning();

    await tx.insert(appointmentStatusHistory).values({
      organizationId: ctx.organization.id,
      appointmentId: existing.id,
      fromStatus: existing.status,
      toStatus: outcome,
      changedByUserId: ctx.user.id,
      actorType: "professional",
    });

    const actionMap = {
      completed: "appointment_completed",
      no_show: "appointment_no_show",
      confirmed: "appointment_confirmed",
    } as const;
    const eventMap = {
      completed: "appointment.completed",
      no_show: "appointment.no_show",
      confirmed: "appointment.confirmed",
    } as const;

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: actionMap[outcome],
      resourceType: "appointment",
      resourceId: existing.id,
      metadata: { fromStatus: existing.status, toStatus: outcome },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: eventMap[outcome],
      aggregateType: "appointment",
      aggregateId: existing.id,
      actorUserId: ctx.user.id,
      payload: {
        appointmentId: existing.id,
        professionalId: existing.professionalId,
      },
    });

    return updated!;
  });
}

export async function listAppointments(
  ctx: AuthorizedRequestContext,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const parsed = listAppointmentsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const conditions = [eq(appointments.organizationId, ctx.organization.id)];
    if (parsed.data.professionalId) {
      conditions.push(eq(appointments.professionalId, parsed.data.professionalId));
    }
    if (parsed.data.status) {
      conditions.push(eq(appointments.status, parsed.data.status));
    }
    if (parsed.data.from) {
      conditions.push(gt(appointments.startsAt, parsed.data.from));
    }
    if (parsed.data.to) {
      conditions.push(lt(appointments.startsAt, parsed.data.to));
    }

    const offset = (parsed.data.page - 1) * parsed.data.pageSize;
    const [items, countRows] = await Promise.all([
      tx
        .select()
        .from(appointments)
        .where(and(...conditions))
        .orderBy(desc(appointments.startsAt))
        .limit(parsed.data.pageSize)
        .offset(offset),
      tx
        .select({ count: sql<number>`count(*)::int` })
        .from(appointments)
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

export async function resolveAppointmentByManagementToken(
  rawToken: string,
  db?: Database
) {
  if (!rawToken || rawToken.length < 16) {
    throw new ForbiddenError("Invalid management token");
  }
  const database = db ?? getDb();
  const tokenHash = hashManagementToken(rawToken);
  const [tokenRow] = await database
    .select()
    .from(appointmentManagementTokens)
    .where(eq(appointmentManagementTokens.tokenHash, tokenHash))
    .limit(1);

  if (
    !tokenRow ||
    tokenRow.revokedAt !== null ||
    tokenRow.expiresAt.getTime() <= Date.now()
  ) {
    throw new ForbiddenError("Appointment management token is invalid or expired");
  }

  return withTenantContext(database, tokenRow.organizationId, async (tx) => {
    const [appt] = await tx
      .select({
        id: appointments.id,
        organizationId: appointments.organizationId,
        professionalId: appointments.professionalId,
        status: appointments.status,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        timezone: appointments.timezone,
      })
      .from(appointments)
      .where(eq(appointments.id, tokenRow.appointmentId))
      .limit(1);

    if (!appt) {
      throw new NotFoundError("Appointment not found");
    }
    return appt;
  });
}

