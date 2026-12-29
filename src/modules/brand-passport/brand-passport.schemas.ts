import { z } from "zod";
import { paginationQuerySchema } from "@/lib/pagination";

const SAFE_TEXT_PATTERN = /^(?!.*<script\b)(?!.*<iframe\b)(?!.*javascript:)[\s\S]*$/i;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const PHONE_REGEX = /^\+?\d{7,20}$/;

const safeText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((v) => SAFE_TEXT_PATTERN.test(v), "Unsafe markup is not allowed");

const optionalHttpsUrl = z
  .string()
  .trim()
  .url("Must be a valid URL")
  .max(300)
  .refine((u) => u.startsWith("https://"), "URL must use https://")
  .nullish();

export const socialLinksSchema = z
  .object({
    linkedin: optionalHttpsUrl,
    instagram: optionalHttpsUrl,
    youtube: optionalHttpsUrl,
    x: optionalHttpsUrl,
  })
  .strict();

export const profileDataSchema = z
  .object({
    displayName: safeText(2, 120).optional(),
    businessName: safeText(2, 160).optional(),
    professionalTitle: safeText(2, 120).optional(),
    biography: safeText(10, 2500).optional(),
    yearsOfExperience: z.number().int().min(0).max(80).optional(),
    profession: safeText(2, 100).optional(),
    location: safeText(2, 120).optional(),
    serviceAreas: z.array(safeText(2, 80)).max(20).optional(),
    services: z.array(safeText(2, 100)).max(25).optional(),
    targetCustomers: z.array(safeText(2, 100)).max(20).optional(),
    specializations: z.array(safeText(2, 100)).max(20).optional(),
    valueProposition: safeText(5, 500).optional(),
    educationalContentFocus: z.array(safeText(2, 100)).max(20).optional(),
    businessEmail: z.string().trim().email().max(160).optional(),
    businessPhone: z
      .string()
      .trim()
      .regex(PHONE_REGEX, "Invalid business phone number")
      .optional(),
    whatsappBusinessNumber: z
      .string()
      .trim()
      .regex(PHONE_REGEX, "Invalid WhatsApp business number")
      .optional(),
    websiteUrl: optionalHttpsUrl,
    socialLinks: socialLinksSchema.optional(),
    credentialOnboardingStatus: z
      .enum(["not_submitted", "pending_r2_vault"])
      .default("pending_r2_vault")
      .optional(),
  })
  .strict();

export type BrandProfileData = z.infer<typeof profileDataSchema>;

export const brandPreferencesSchema = z
  .object({
    primaryColor: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, "primaryColor must be a #RRGGBB hex color")
      .optional(),
    secondaryColor: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, "secondaryColor must be a #RRGGBB hex color")
      .optional(),
    accentColor: z
      .string()
      .trim()
      .regex(HEX_COLOR_REGEX, "accentColor must be a #RRGGBB hex color")
      .optional(),
    typographyPreference: z
      .enum(["modern_sans", "classic_serif", "editorial", "minimal"])
      .optional(),
    visualStyle: z
      .enum(["institutional", "approachable", "minimalist", "executive"])
      .optional(),
    logoAssetId: z.string().uuid().nullish(),
    profilePhotoAssetId: z.string().uuid().nullish(),
  })
  .strict();

export type BrandPreferences = z.infer<typeof brandPreferencesSchema>;

export const communicationPreferencesSchema = z
  .object({
    primaryLanguage: z.string().trim().min(2).max(20).optional(),
    additionalLanguages: z.array(z.string().trim().min(2).max(20)).max(10).optional(),
    communicationTone: z
      .enum(["educational", "warm", "formal", "concise"])
      .optional(),
    contentPreferences: z.array(safeText(2, 100)).max(20).optional(),
    approvedCtas: z.array(safeText(2, 120)).max(10).optional(),
    audiencePreferences: z.array(safeText(2, 100)).max(15).optional(),
  })
  .strict();

export type CommunicationPreferences = z.infer<
  typeof communicationPreferencesSchema
>;

export const initializeBrandPassportSchema = z
  .object({
    profileData: profileDataSchema.default({}),
    brandPreferences: brandPreferencesSchema.default({}),
    communicationPreferences: communicationPreferencesSchema.default({}),
  })
  .strict()
  .default({
    profileData: {},
    brandPreferences: {},
    communicationPreferences: {},
  });

export const updateBrandDraftSchema = z
  .object({
    expectedRevision: z.number().int().min(1).optional(),
    profileData: profileDataSchema.optional(),
    brandPreferences: brandPreferencesSchema.optional(),
    communicationPreferences: communicationPreferencesSchema.optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.profileData !== undefined ||
      d.brandPreferences !== undefined ||
      d.communicationPreferences !== undefined,
    "At least one Brand Passport section must be provided"
  );

export const createDraftFromVersionSchema = z
  .object({
    sourceVersionId: z.string().uuid().optional(),
  })
  .strict()
  .default({});

export const submitBrandVersionSchema = z
  .object({
    versionId: z.string().uuid("versionId must be a valid UUID"),
  })
  .strict();

export const approveBrandVersionSchema = z
  .object({
    versionId: z.string().uuid("versionId must be a valid UUID"),
    reason: safeText(2, 500).optional(),
  })
  .strict();

export const rejectBrandVersionSchema = z
  .object({
    versionId: z.string().uuid("versionId must be a valid UUID"),
    reason: safeText(3, 500),
  })
  .strict();

export const listBrandVersionsQuerySchema = paginationQuerySchema;

