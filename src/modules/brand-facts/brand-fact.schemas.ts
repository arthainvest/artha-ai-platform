import { z } from "zod";
import { brandFactTypeEnum } from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export const SENSITIVE_FACT_TYPES = new Set<string>([
  "clients_served",
  "aum_claim",
  "award",
  "achievement",
]);

export const PROHIBITED_CLAIM_PATTERN =
  /\b(guaranteed\s+returns?|risk[-\s]*free|assured\s+returns?|100%\s+safe|zero\s+risk|outperform\s+market)\b/i;

export const createBrandFactSchema = z
  .object({
    factType: z.enum(brandFactTypeEnum.enumValues),
    structuredValue: z.record(z.string(), z.unknown()).default({}),
    displayValue: z.string().trim().min(2).max(500),
    evidenceReference: z.string().trim().max(300).nullish(),
    source: z.string().trim().min(2).max(160),
    publicVisibility: z.boolean().default(false),
    effectiveFrom: z.coerce.date().optional(),
    effectiveTo: z.coerce.date().nullish(),
  })
  .strict();

export const brandFactReviewSchema = z
  .object({
    versionId: z.string().uuid(),
    reason: z.string().trim().min(2).max(500).optional(),
  })
  .strict();

export const brandFactRejectSchema = z
  .object({
    versionId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const listBrandFactsQuerySchema = paginationQuerySchema;

