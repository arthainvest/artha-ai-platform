import { z } from "zod";
import { attributionMetadataSchema } from "@/modules/enquiries/enquiry.schemas";

export const appointmentIdParamSchema = z
  .string()
  .uuid("Invalid appointment ID");
export const appointmentTypeIdParamSchema = z
  .string()
  .uuid("Invalid appointment type ID");

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const ianaTimezoneSchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .refine(isValidIanaTimezone, "Invalid IANA timezone identifier");

export const createAppointmentTypeSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  durationMinutes: z.number().int().min(10).max(180).default(30),
  bufferBeforeMinutes: z.number().int().min(0).max(60).default(0),
  bufferAfterMinutes: z.number().int().min(0).max(60).default(10),
  mode: z.enum(["phone_call", "video_meeting", "in_person"]).default("phone_call"),
  meetingInstructions: z.string().trim().max(500).optional(),
  minNoticeMinutes: z.number().int().min(0).max(10080).default(120),
  maxHorizonDays: z.number().int().min(1).max(180).default(30),
  autoConfirm: z.boolean().default(true),
  isPublicBookable: z.boolean().default(true),
});

export const createAvailabilityRuleSchema = z
  .object({
    timezone: ianaTimezoneSchema.default("Asia/Kolkata"),
    dayOfWeek: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
    effectiveFrom: z.coerce.date().optional(),
    effectiveTo: z.coerce.date().optional(),
  })
  .refine((d) => d.startMinute < d.endMinute, {
    message: "startMinute must be less than endMinute",
  });

export const createAvailabilityExceptionSchema = z
  .object({
    exceptionDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "exceptionDate must be YYYY-MM-DD"),
    exceptionType: z.enum([
      "unavailable",
      "holiday",
      "leave",
      "custom_window",
      "closure",
    ]),
    customStartMinute: z.number().int().min(0).max(1439).optional(),
    customEndMinute: z.number().int().min(1).max(1440).optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .refine(
    (d) =>
      d.exceptionType !== "custom_window" ||
      (d.customStartMinute !== undefined &&
        d.customEndMinute !== undefined &&
        d.customStartMinute < d.customEndMinute),
    { message: "custom_window requires valid customStartMinute < customEndMinute" }
  );

export const getSlotsQuerySchema = z.object({
  appointmentTypeId: z.string().uuid(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const publicBookAppointmentSchema = z
  .object({
    appointmentTypeId: z.string().uuid(),
    startsAt: z.coerce.date(),
    name: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .refine((v) => !/[<>]/.test(v), "HTML characters are not allowed"),
    email: z.string().trim().toLowerCase().email().max(160).optional(),
    phone: z
      .string()
      .trim()
      .min(7)
      .max(20)
      .regex(/^[+\d\s()-]+$/, "Invalid phone format")
      .optional(),
    enquiryCategory: z.string().trim().max(64).default("general_consultation"),
    privacyNoticeAcknowledged: z.literal(true, {
      error: "Privacy notice acknowledgement is required",
    }),
    privacyNoticeVersion: z.string().trim().min(1).max(40).default("v1"),
    marketingConsentGranted: z.boolean().default(false),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
    honeypot: z.string().max(100).optional(),
    attribution: attributionMetadataSchema,
  })
  .refine((d) => Boolean(d.email || d.phone), {
    message: "At least one contact method (email or phone) is required",
  });

export const manualBookAppointmentSchema = z.object({
  appointmentTypeId: z.string().uuid(),
  contactId: z.string().uuid(),
  leadId: z.string().uuid().optional(),
  startsAt: z.coerce.date(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

export const rescheduleAppointmentSchema = z.object({
  newStartsAt: z.coerce.date(),
  reason: z.string().trim().max(500).optional(),
});

export const cancelAppointmentSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const listAppointmentsQuerySchema = z.object({
  professionalId: z.string().uuid().optional(),
  status: z
    .enum([
      "pending_confirmation",
      "confirmed",
      "completed",
      "cancelled",
      "no_show",
      "rescheduled",
    ])
    .optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

