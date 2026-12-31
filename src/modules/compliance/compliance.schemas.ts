import { z } from "zod";
import { CHANNEL_TYPES, VERTICAL_TYPES } from "@/modules/content/content.schemas";

export const reviewRequestIdParamSchema = z
  .string()
  .uuid("Invalid review request ID");
export const findingIdParamSchema = z.string().uuid("Invalid finding ID");
export const authIdParamSchema = z
  .string()
  .uuid("Invalid publication authorization ID");
export const versionIdParamSchema = z
  .string()
  .uuid("Invalid content version ID");

export const runPreflightSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  includeAdvisoryAi: z.boolean().default(false),
});

export const createOrgPolicySchema = z.object({
  policyKey: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(3).max(160),
  vertical: z.enum(VERTICAL_TYPES).default("mfd"),
  blockedPhrases: z.array(z.string().trim().min(2).max(120)).max(50).default([]),
  warningPhrases: z.array(z.string().trim().min(2).max(120)).max(50).default([]),
  requireDisclosure: z.literal(true).default(true),
});

export const submitReviewSchema = z.object({
  preflightRunId: z.string().uuid("Invalid preflight run ID"),
  targetChannel: z.enum(CHANNEL_TYPES).default("website"),
  submissionNote: z.string().trim().max(1000).optional(),
});

export const assignReviewerSchema = z.object({
  reviewerUserId: z.string().uuid("Invalid reviewer user ID"),
});

export const acknowledgeFindingSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export const reviewDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected", "changes_requested"]),
  comment: z.string().trim().min(5).max(2000),
});

export const authorizePublicationSchema = z.object({
  channel: z.enum(CHANNEL_TYPES),
  expiresAt: z.coerce.date().optional(),
});

export const revokePublicationSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export const listReviewQueueQuerySchema = z.object({
  status: z
    .enum([
      "submitted",
      "under_review",
      "changes_requested",
      "approved",
      "rejected",
      "withdrawn",
      "invalidated",
    ])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

