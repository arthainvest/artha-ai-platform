import { and, eq, inArray } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  appointments,
  appointmentTypes,
  availabilityExceptions,
  availabilityRules,
} from "@/db/schema/appointments";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import {
  createAppointmentTypeSchema,
  createAvailabilityExceptionSchema,
  createAvailabilityRuleSchema,
  getSlotsQuerySchema,
} from "./appointment.schemas";
import {
  enumerateDateKeys,
  getLocalDateParts,
  localDateMinuteToUtc,
} from "./timezone";

export type AppointmentTypeRecord = typeof appointmentTypes.$inferSelect;
export type AvailabilityRuleRecord = typeof availabilityRules.$inferSelect;
export type AvailabilityExceptionRecord =
  typeof availabilityExceptions.$inferSelect;

export interface AvailableSlot {
  startsAt: string;
  endsAt: string;
  timezone: string;
}

export async function createAppointmentType(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createAppointmentTypeSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const existing = await tx
      .select({ id: appointmentTypes.id })
      .from(appointmentTypes)
      .where(
        and(
          eq(appointmentTypes.organizationId, ctx.organization.id),
          eq(appointmentTypes.professionalId, profId),
          eq(appointmentTypes.slug, parsed.data.slug)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictError("Appointment type slug already exists");
    }

    const [created] = await tx
      .insert(appointmentTypes)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        ...parsed.data,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "appointment_type_created",
      resourceType: "appointment_type",
      resourceId: created!.id,
      metadata: { slug: created!.slug, durationMinutes: created!.durationMinutes },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "appointment_type.created",
      aggregateType: "appointment_type",
      aggregateId: created!.id,
      actorUserId: ctx.user.id,
      payload: {
        appointmentTypeId: created!.id,
        professionalId: profId,
      },
    });

    return created!;
  });
}

export async function createAvailabilityRule(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createAvailabilityRuleSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [rule] = await tx
      .insert(availabilityRules)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        timezone: parsed.data.timezone,
        dayOfWeek: parsed.data.dayOfWeek,
        startMinute: parsed.data.startMinute,
        endMinute: parsed.data.endMinute,
        effectiveFrom: parsed.data.effectiveFrom ?? new Date(),
        effectiveTo: parsed.data.effectiveTo ?? null,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "availability_updated",
      resourceType: "availability_rule",
      resourceId: rule!.id,
      metadata: { dayOfWeek: rule!.dayOfWeek, timezone: rule!.timezone },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "availability.updated",
      aggregateType: "availability_rule",
      aggregateId: rule!.id,
      actorUserId: ctx.user.id,
      payload: { professionalId: profId, ruleId: rule!.id },
    });

    return rule!;
  });
}

export async function createAvailabilityException(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createAvailabilityExceptionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [exc] = await tx
      .insert(availabilityExceptions)
      .values({
        organizationId: ctx.organization.id,
        professionalId: profId,
        ...parsed.data,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "availability_updated",
      resourceType: "availability_rule",
      resourceId: exc!.id,
      metadata: {
        exceptionDate: exc!.exceptionDate,
        exceptionType: exc!.exceptionType,
      },
    });

    return exc!;
  });
}

/**
 * Pure deterministic slot generator accounting for recurring weekly windows,
 * exceptions, duration, buffers, minNotice, maxHorizon, and active appointments.
 */
export function computeAvailableSlots(input: {
  rules: AvailabilityRuleRecord[];
  exceptions: AvailabilityExceptionRecord[];
  existingAppointments: Array<{ bufferedStartsAt: Date; bufferedEndsAt: Date }>;
  appointmentType: AppointmentTypeRecord;
  fromDate: string;
  toDate: string;
  now?: Date;
}): AvailableSlot[] {
  const now = input.now ?? new Date();
  const minStartMs =
    now.getTime() + input.appointmentType.minNoticeMinutes * 60_000;
  const maxEndMs =
    now.getTime() + input.appointmentType.maxHorizonDays * 86_400_000;

  const dateKeys = enumerateDateKeys(input.fromDate, input.toDate);
  const exceptionMap = new Map<string, AvailabilityExceptionRecord[]>();
  for (const exc of input.exceptions) {
    const list = exceptionMap.get(exc.exceptionDate) ?? [];
    list.push(exc);
    exceptionMap.set(exc.exceptionDate, list);
  }

  const slots: AvailableSlot[] = [];
  const durationMs = input.appointmentType.durationMinutes * 60_000;
  const bufferBeforeMs = input.appointmentType.bufferBeforeMinutes * 60_000;
  const bufferAfterMs = input.appointmentType.bufferAfterMinutes * 60_000;

  for (const dateKey of dateKeys) {
    const dayExceptions = exceptionMap.get(dateKey) ?? [];
    const blockedAllDay = dayExceptions.some(
      (e) =>
        e.exceptionType === "holiday" ||
        e.exceptionType === "leave" ||
        e.exceptionType === "unavailable" ||
        e.exceptionType === "closure"
    );
    if (blockedAllDay) {
      continue;
    }

    const customWindows = dayExceptions.filter(
      (e) =>
        e.exceptionType === "custom_window" &&
        e.customStartMinute !== null &&
        e.customEndMinute !== null
    );

    const activeRules = input.rules.filter((r) => r.isActive);
    const primaryTimezone = activeRules[0]?.timezone ?? "Asia/Kolkata";

    const windows: Array<{
      timezone: string;
      startMinute: number;
      endMinute: number;
    }> = [];

    if (customWindows.length > 0) {
      for (const cw of customWindows) {
        windows.push({
          timezone: primaryTimezone,
          startMinute: cw.customStartMinute!,
          endMinute: cw.customEndMinute!,
        });
      }
    } else {
      const sampleUtc = localDateMinuteToUtc(dateKey, 720, primaryTimezone);
      if (!sampleUtc) continue;
      const localParts = getLocalDateParts(sampleUtc, primaryTimezone);
      for (const rule of activeRules) {
        if (rule.dayOfWeek !== localParts.dayOfWeek) continue;
        if (rule.effectiveFrom.getTime() > sampleUtc.getTime()) continue;
        if (rule.effectiveTo && rule.effectiveTo.getTime() <= sampleUtc.getTime()) {
          continue;
        }
        windows.push({
          timezone: rule.timezone,
          startMinute: rule.startMinute,
          endMinute: rule.endMinute,
        });
      }
    }

    for (const win of windows) {
      for (
        let minute = win.startMinute;
        minute + input.appointmentType.durationMinutes <= win.endMinute;
        minute += input.appointmentType.durationMinutes
      ) {
        const startUtc = localDateMinuteToUtc(dateKey, minute, win.timezone);
        if (!startUtc) continue;

        const startMs = startUtc.getTime();
        const endMs = startMs + durationMs;
        if (startMs < minStartMs || endMs > maxEndMs) continue;

        const bufStartMs = startMs - bufferBeforeMs;
        const bufEndMs = endMs + bufferAfterMs;

        const overlaps = input.existingAppointments.some(
          (appt) =>
            bufStartMs < appt.bufferedEndsAt.getTime() &&
            bufEndMs > appt.bufferedStartsAt.getTime()
        );
        if (overlaps) continue;

        slots.push({
          startsAt: startUtc.toISOString(),
          endsAt: new Date(endMs).toISOString(),
          timezone: win.timezone,
        });
      }
    }
  }

  return slots;
}

export async function getAvailableAppointmentSlots(
  input: {
    organizationId: string;
    professionalId: string;
    rawQuery: unknown;
    publicOnly?: boolean;
  },
  db: Database = getDb()
): Promise<{
  appointmentType: {
    id: string;
    name: string;
    durationMinutes: number;
    mode: string;
  };
  slots: AvailableSlot[];
}> {
  const parsed = getSlotsQuerySchema.safeParse(input.rawQuery);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const env = getEnv();
  const prof = await findProfessionalById(
    db,
    input.organizationId,
    input.professionalId
  );
  if (!prof || prof.status !== "active") {
    throw new NotFoundError("Active professional not found");
  }

  return withTenantContext(db, input.organizationId, async (tx) => {
    const [apptType] = await tx
      .select()
      .from(appointmentTypes)
      .where(
        and(
          eq(appointmentTypes.organizationId, input.organizationId),
          eq(appointmentTypes.professionalId, input.professionalId),
          eq(appointmentTypes.id, parsed.data.appointmentTypeId),
          eq(appointmentTypes.isActive, true)
        )
      )
      .limit(1);

    if (!apptType || (input.publicOnly && !apptType.isPublicBookable)) {
      throw new NotFoundError("Eligible appointment type not found");
    }

    const boundedHorizon = Math.min(
      apptType.maxHorizonDays,
      env.APPOINTMENT_MAX_HORIZON_DAYS
    );
    const boundedType = { ...apptType, maxHorizonDays: boundedHorizon };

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
          bufferedStartsAt: appointments.bufferedStartsAt,
          bufferedEndsAt: appointments.bufferedEndsAt,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.organizationId, input.organizationId),
            eq(appointments.professionalId, input.professionalId),
            inArray(appointments.status, ["pending_confirmation", "confirmed"])
          )
        ),
    ]);

    const slots = computeAvailableSlots({
      rules,
      exceptions,
      existingAppointments: existing,
      appointmentType: boundedType,
      fromDate: parsed.data.fromDate,
      toDate: parsed.data.toDate,
    });

    return {
      appointmentType: {
        id: apptType.id,
        name: apptType.name,
        durationMinutes: apptType.durationMinutes,
        mode: apptType.mode,
      },
      slots,
    };
  });
}

