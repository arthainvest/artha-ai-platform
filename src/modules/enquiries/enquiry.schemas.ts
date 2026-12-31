import { z } from "zod";

export const enquiryIdParamSchema = z.string().uuid("Invalid enquiry ID");

export const ENQUIRY_CATEGORIES = [
  "sip_planning",
  "goal_planning",
  "elss_tax_saving",
  "portfolio_review_enquiry",
  "general_consultation",
] as const;

export const attributionMetadataSchema = z
  .object({
    ctaType: z.string().trim().max(40).optional(),
    utmSource: z.string().trim().max(80).optional(),
    utmMedium: z.string().trim().max(80).optional(),
    utmCampaign: z.string().trim().max(120).optional(),
    utmContent: z.string().trim().max(120).optional(),
    campaignRef: z.string().trim().max(120).optional(),
    sessionToken: z
      .string()
      .trim()
      .min(12)
      .max(128)
      .regex(/^[a-zA-Z0-9_-]+$/)
      .optional(),
    campaignShortCode: z
      .string()
      .trim()
      .min(4)
      .max(40)
      .regex(/^[a-zA-Z0-9_-]+$/)
      .optional(),
  })
  .optional();

export const publicEnquirySchema = z
  .object({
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
    preferredContactMethod: z
      .enum(["phone", "email", "whatsapp"])
      .default("phone"),
    enquiryCategory: z.enum(ENQUIRY_CATEGORIES).default("general_consultation"),
    message: z
      .string()
      .trim()
      .max(2000)
      .refine((v) => !/<script|<iframe|javascript:/i.test(v), "Unsafe markup")
      .optional(),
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

export const listEnquiriesQuerySchema = z.object({
  professionalId: z.string().uuid().optional(),
  status: z
    .enum(["received", "matched", "ambiguous_review", "spam_blocked"])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

