import { z } from "zod";
import {
  dataProvenanceEnum,
  leadStatusEnum,
  priorityEnum,
} from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export type LeadPriority = (typeof priorityEnum.enumValues)[number];
export type DataProvenance = (typeof dataProvenanceEnum.enumValues)[number];
export type LeadStatus = (typeof leadStatusEnum.enumValues)[number];

/**
 * Parses a decimal monetary value without floating-point precision loss.
 * Accepts string or finite number, validates up to 2 decimal places,
 * and returns a normalized "12345.00" string.
 */
export function normalizeMonetaryAmount(value: string | number): string | null {
  const raw =
    typeof value === "number"
      ? Number.isFinite(value)
        ? String(value)
        : "INVALID"
      : value.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return null;
  }

  const [whole, frac = ""] = raw.split(".");
  if (whole.length > 16) {
    return null;
  }
  return `${whole}.${frac.padEnd(2, "0")}`;
}

/**
 * Converts a normalized "12345.67" string to exact integer minor units (BigInt)
 * for precision-safe range comparisons.
 */
export function toMinorUnits(normalized: string): bigint {
  const [whole, frac = "00"] = normalized.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(frac.padEnd(2, "0"));
}

const monetarySchema = z
  .union([z.string(), z.number()])
  .transform((val, ctx) => {
    const normalized = normalizeMonetaryAmount(val);
    if (normalized === null) {
      ctx.addIssue({
        code: "custom",
        message:
          "Monetary amount must be a non-negative decimal with at most 2 decimal places",
      });
      return z.NEVER;
    }
    return normalized;
  })
  .nullish();

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "budgetCurrency must be a 3-letter ISO currency code")
  .default("INR");

export const leadIdParamSchema = z.string().uuid("Invalid lead ID format");

export const createLeadSchema = z
  .object({
    contactId: z.string().uuid("Invalid contactId format"),
    title: z
      .string()
      .trim()
      .min(2, "Lead title must be at least 2 characters")
      .max(200, "Lead title must be at most 200 characters"),
    description: z.string().trim().max(4000).nullish(),
    priority: z.enum(priorityEnum.enumValues).default("medium"),
    source: z.string().trim().min(1).max(64).default("manual"),
    assignedUserId: z.string().uuid("Invalid assignedUserId").nullish(),
    productInterest: z.string().trim().max(120).nullish(),
    budgetMin: monetarySchema,
    budgetMax: monetarySchema,
    budgetCurrency: currencySchema,
    budgetProvenance: z.enum(dataProvenanceEnum.enumValues).default("unverified"),
    investmentHorizon: z.string().trim().max(120).nullish(),
    nextFollowUpAt: z.coerce.date().nullish(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.budgetMin &&
      data.budgetMax &&
      toMinorUnits(data.budgetMin) > toMinorUnits(data.budgetMax)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["budgetMin"],
        message: "budgetMin cannot exceed budgetMax",
      });
    }
  });

export const updateLeadSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(4000).nullish(),
    priority: z.enum(priorityEnum.enumValues).optional(),
    source: z.string().trim().min(1).max(64).optional(),
    productInterest: z.string().trim().max(120).nullish(),
    budgetMin: monetarySchema,
    budgetMax: monetarySchema,
    budgetCurrency: currencySchema.optional(),
    budgetProvenance: z.enum(dataProvenanceEnum.enumValues).optional(),
    investmentHorizon: z.string().trim().max(120).nullish(),
    nextFollowUpAt: z.coerce.date().nullish(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one updatable field must be provided",
  });

export const changeLeadStatusSchema = z
  .object({
    status: z.enum(leadStatusEnum.enumValues),
    lostReason: z.string().trim().max(1000).nullish(),
  })
  .strict();

export const assignLeadSchema = z
  .object({
    assignedUserId: z.string().uuid("Invalid assignedUserId").nullable(),
  })
  .strict();

export const listLeadsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z.enum(leadStatusEnum.enumValues).optional(),
  priority: z.enum(priorityEnum.enumValues).optional(),
  source: z.string().trim().max(64).optional(),
  assignedUserId: z.string().uuid("Invalid assignedUserId").optional(),
  contactId: z.string().uuid("Invalid contactId").optional(),
  productInterest: z.string().trim().max(120).optional(),
  followUpFrom: z.coerce.date().optional(),
  followUpTo: z.coerce.date().optional(),
  createdFrom: z.coerce.date().optional(),
  createdTo: z.coerce.date().optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export interface SafeLead {
  id: string;
  organizationId: string;
  contactId: string;
  title: string;
  description: string | null;
  status: LeadStatus;
  priority: LeadPriority;
  source: string;
  assignedUserId: string | null;
  productInterest: string | null;
  budgetMin: string | null;
  budgetMax: string | null;
  budgetCurrency: string;
  budgetProvenance: DataProvenance;
  investmentHorizon: string | null;
  nextFollowUpAt: Date | null;
  convertedAt: Date | null;
  lostReason: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

