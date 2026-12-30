import { z } from "zod";
import {
  channelTypeEnum,
  disclosureCategoryEnum,
  verticalTypeEnum,
} from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export const createDisclosureSchema = z
  .object({
    category: z.enum(disclosureCategoryEnum.enumValues),
    title: z.string().trim().min(3).max(160),
    disclosureText: z.string().trim().min(10).max(4000),
    language: z.string().trim().min(2).max(20).default("en"),
    applicableVertical: z.enum(verticalTypeEnum.enumValues).default("mfd"),
    contentCategory: z.string().trim().max(80).nullish(),
    applicableChannel: z.enum(channelTypeEnum.enumValues).nullish(),
    effectiveFrom: z.coerce.date().optional(),
    effectiveTo: z.coerce.date().nullish(),
  })
  .strict()
  .refine(
    (d) =>
      !d.effectiveFrom ||
      !d.effectiveTo ||
      d.effectiveTo.getTime() > d.effectiveFrom.getTime(),
    "effectiveTo must be after effectiveFrom"
  );

export const disclosureReviewSchema = z
  .object({
    versionId: z.string().uuid(),
    reason: z.string().trim().min(2).max(500).optional(),
  })
  .strict();

export const disclosureRejectSchema = z
  .object({
    versionId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const listDisclosuresQuerySchema = paginationQuerySchema;

