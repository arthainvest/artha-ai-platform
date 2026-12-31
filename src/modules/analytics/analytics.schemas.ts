import { z } from "zod";
import { ianaTimezoneSchema } from "@/modules/appointments/appointment.schemas";
import { CHANNEL_TYPES } from "@/modules/content/content.schemas";

export const campaignIdParamSchema = z.string().uuid("Invalid campaign ID");
export const reportIdParamSchema = z.string().uuid("Invalid report ID");

export const PUBLIC_ANALYTICS_EVENT_TYPES = [
  "trust_page.viewed",
  "digital_identity.visited",
  "digital_card.viewed",
  "digital_card.downloaded",
  "qr_link.visited",
  "cta.clicked",
  "whatsapp_cta.clicked",
  "enquiry_form.started",
  "appointment.availability_viewed",
  "content.tracked_link_clicked",
] as const;

export type PublicAnalyticsEventType =
  (typeof PUBLIC_ANALYTICS_EVENT_TYPES)[number];

export const CTA_TRACKED_TYPES = [
  "whatsapp",
  "phone",
  "email",
  "website",
  "social_profile",
  "digital_card",
  "enquiry",
  "appointment_booking",
] as const;

export const publicAnalyticsEventSchema = z.object({
  eventType: z.enum(PUBLIC_ANALYTICS_EVENT_TYPES),
  sessionToken: z
    .string()
    .trim()
    .min(12)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  sessionConsentGranted: z.boolean().default(false),
  ctaType: z.enum(CTA_TRACKED_TYPES).optional(),
  campaignShortCode: z
    .string()
    .trim()
    .min(4)
    .max(40)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  occurredAt: z.coerce.date().optional(),
  metadata: z
    .object({
      referrerDomain: z.string().trim().max(120).optional(),
      viewportClass: z.enum(["mobile", "tablet", "desktop"]).optional(),
    })
    .optional(),
});

export const analyticsRangeQuerySchema = z.object({
  preset: z
    .enum([
      "today",
      "last_7_days",
      "last_30_days",
      "current_month",
      "previous_month",
      "custom",
    ])
    .default("last_30_days"),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  timezone: ianaTimezoneSchema.default("Asia/Kolkata"),
  comparePrevious: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
});

export const createCampaignSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional(),
  channel: z.enum(CHANNEL_TYPES).default("other"),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
  contentVersionId: z.string().uuid().optional(),
});

export const updateCampaignSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  status: z.enum(["draft", "active", "paused", "archived"]).optional(),
  startsAt: z.coerce.date().nullable().optional(),
  endsAt: z.coerce.date().nullable().optional(),
});

export const createCampaignLinkSchema = z.object({
  destinationType: z
    .enum(["trust_page", "digital_identity", "content", "cta"])
    .default("trust_page"),
  trustPageId: z.string().uuid().optional(),
  contentVersionId: z.string().uuid().optional(),
  ctaType: z.enum(CTA_TRACKED_TYPES).optional(),
  utmSource: z.string().trim().max(80).optional(),
  utmMedium: z.string().trim().max(80).optional(),
  utmCampaign: z.string().trim().max(120).optional(),
  utmContent: z.string().trim().max(120).optional(),
  utmTerm: z.string().trim().max(120).optional(),
});

export const generateMonthlyReportSchema = z.object({
  reportMonth: z.string().regex(/^\d{4}-\d{2}$/, "Must be YYYY-MM"),
  reportingTimezone: ianaTimezoneSchema.default("Asia/Kolkata"),
});

export const exportReportQuerySchema = z.object({
  format: z.enum(["json", "markdown", "csv"]).default("json"),
});

