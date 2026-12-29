import { z } from "zod";
import {
  onboardingStatusEnum,
  professionalStatusEnum,
  verticalTypeEnum,
} from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export type OnboardingStatus =
  (typeof onboardingStatusEnum.enumValues)[number];

export const professionalIdParamSchema = z
  .string()
  .uuid("Invalid professional ID format");

export const createProfessionalSchema = z
  .object({
    vertical: z.enum(verticalTypeEnum.enumValues).default("mfd"),
    displayName: z.string().trim().min(2).max(120),
    professionalTitle: z.string().trim().min(2).max(120).nullish(),
    userId: z.string().uuid("Invalid userId").nullish(),
  })
  .strict();

export const updateProfessionalSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    professionalTitle: z.string().trim().min(2).max(120).nullable().optional(),
  })
  .strict()
  .refine(
    (d) => d.displayName !== undefined || d.professionalTitle !== undefined,
    "At least one updatable field must be provided"
  );

export const listProfessionalsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(professionalStatusEnum.enumValues).optional(),
  vertical: z.enum(verticalTypeEnum.enumValues).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

export type ListProfessionalsQuery = z.infer<
  typeof listProfessionalsQuerySchema
>;

export const suspendProfessionalSchema = z
  .object({
    reason: z.string().trim().min(2).max(500),
  })
  .strict();

export const archiveProfessionalSchema = z
  .object({
    reason: z.string().trim().min(2).max(500).optional(),
  })
  .strict()
  .default({});

