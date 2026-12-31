import { z } from "zod";
import { ValidationError } from "@/modules/authorization/authorization.errors";

export const RESERVED_SLUGS = new Set([
  "api",
  "admin",
  "dashboard",
  "login",
  "signup",
  "settings",
  "assets",
  "support",
  "public",
  "widget",
  "health",
  "webhooks",
  "auth",
  "organizations",
  "professionals",
]);

export const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{2,62})[a-z0-9]$/;

export function normalizeAndValidateSlug(rawSlug: string): string {
  const normalized = rawSlug.trim().toLowerCase();
  if (!SLUG_REGEX.test(normalized) || normalized.includes("--")) {
    throw new ValidationError(
      "Slug must be 4-64 lowercase alphanumeric characters or single hyphens"
    );
  }
  if (RESERVED_SLUGS.has(normalized)) {
    throw new ValidationError(`Slug "${normalized}" is reserved`);
  }
  return normalized;
}

export const WEBSITE_SECTION_IDS = [
  "hero",
  "about",
  "services",
  "credentials",
  "experience",
  "facts",
  "resources",
  "testimonials",
  "contact",
  "disclosures",
  "social_links",
  "whatsapp_cta",
  "appointment_cta",
  "enquiry_cta",
] as const;

export type WebsiteSectionId = (typeof WEBSITE_SECTION_IDS)[number];

export const DISABLED_UNTIL_R6_SECTIONS = new Set<WebsiteSectionId>([]);

export const CTA_TYPES = [
  "call",
  "email",
  "whatsapp",
  "website",
  "social",
  "vcard",
  "appointment",
  "enquiry",
] as const;

export type CtaType = (typeof CTA_TYPES)[number];

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const SAFE_TEXT_PATTERN = /^(?!.*<script\b)(?!.*<iframe\b)(?!.*javascript:)[\s\S]*$/i;

const safeText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((v) => SAFE_TEXT_PATTERN.test(v), "Unsafe markup is not allowed");

export const themeConfigSchema = z
  .object({
    preset: z.enum(["minimal", "editorial", "professional"]).default("minimal"),
    backgroundColor: z
      .string()
      .regex(HEX_COLOR_REGEX, "Invalid hex color")
      .default("#FAFAFA"),
    primaryColor: z
      .string()
      .regex(HEX_COLOR_REGEX, "Invalid hex color")
      .default("#0F172A"),
    accentColor: z
      .string()
      .regex(HEX_COLOR_REGEX, "Invalid hex color")
      .default("#1D4ED8"),
    typographyToken: z
      .enum(["modern_sans", "editorial_serif", "clean_geometric"])
      .default("modern_sans"),
    spacingPreset: z.enum(["compact", "balanced", "airy"]).default("balanced"),
  })
  .strict();

export const seoConfigSchema = z
  .object({
    metaTitle: safeText(2, 120).optional(),
    metaDescription: safeText(10, 300).optional(),
    indexable: z.boolean().default(true),
  })
  .strict();

export const websiteDraftConfigSchema = z
  .object({
    pageTitle: safeText(2, 120),
    headline: safeText(2, 180),
    introduction: safeText(10, 1500).optional(),
    enabledSections: z
      .array(z.enum(WEBSITE_SECTION_IDS))
      .min(1)
      .max(14)
      .refine(
        (sections) =>
          !sections.some((s) => DISABLED_UNTIL_R6_SECTIONS.has(s)),
        "Appointment and enquiry sections are unavailable until R6"
      ),
    selectedCredentialIds: z.array(z.string().uuid()).max(20).default([]),
    selectedFactIds: z.array(z.string().uuid()).max(20).default([]),
    selectedAssetIds: z.array(z.string().uuid()).max(10).default([]),
    selectedTestimonialIds: z.array(z.string().uuid()).max(10).default([]),
    approvedContentVersionIds: z.array(z.string().uuid()).max(10).default([]),
    whatsappPrefillText: safeText(2, 200).optional(),
    enableWidget: z.boolean().default(false),
    theme: themeConfigSchema.default({
      preset: "minimal",
      backgroundColor: "#FAFAFA",
      primaryColor: "#0F172A",
      accentColor: "#1D4ED8",
      typographyToken: "modern_sans",
      spacingPreset: "balanced",
    }),
    seo: seoConfigSchema.default({ indexable: true }),
  })
  .strict();

export type WebsiteDraftConfig = z.infer<typeof websiteDraftConfigSchema>;

export const createTrustPageSchema = z
  .object({
    slug: z.string().trim().min(4).max(64),
    config: websiteDraftConfigSchema,
    widgetConfigId: z.string().uuid().nullish(),
  })
  .strict();

export const updateTrustPageDraftSchema = z
  .object({
    expectedRevision: z.number().int().min(1).optional(),
    config: websiteDraftConfigSchema,
    widgetConfigId: z.string().uuid().nullish(),
  })
  .strict();

export const changeSlugSchema = z
  .object({
    slug: z.string().trim().min(4).max(64),
  })
  .strict();

export const publishTrustPageSchema = z
  .object({
    expectedRevision: z.number().int().min(1),
  })
  .strict();

/**
 * Generates a safe `https://wa.me/<digits>` click-to-chat URL from an
 * approved public WhatsApp business number.
 */
export function buildWhatsAppClickToChatUrl(
  rawPhone: string | null | undefined,
  prefillText?: string
): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/[^\d]/g, "");
  if (digits.length < 7 || digits.length > 20) return null;
  const base = `https://wa.me/${digits}`;
  if (prefillText && prefillText.trim().length > 0) {
    return `${base}?text=${encodeURIComponent(prefillText.trim())}`;
  }
  return base;
}

