import { z } from "zod";
import {
  documentApprovalStatusEnum,
  documentProcessingStatusEnum,
} from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export const documentIdParamSchema = z
  .string()
  .uuid("Invalid document ID format");

export const createKnowledgeDocumentSchema = z
  .object({
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(2000).nullish(),
    documentType: z.string().trim().min(2).max(64),
    sourceType: z
      .enum(["upload", "manual_text", "external_reference"])
      .default("upload"),
    sourceReference: z.string().trim().max(500).nullish(),
  })
  .strict();

export const updateKnowledgeDocumentSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).nullish(),
    documentType: z.string().trim().min(2).max(64).optional(),
    sourceReference: z.string().trim().max(500).nullish(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one updatable field must be provided",
  });

export const ingestManualTextSchema = z
  .object({
    content: z.string().trim().min(1, "Document content is required"),
    mimeType: z.enum(["text/plain", "text/markdown"]).default("text/plain"),
  })
  .strict();

export const reasonActionSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "Reason must be at least 3 characters")
      .max(1000),
  })
  .strict();

export const listKnowledgeDocumentsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  documentType: z.string().trim().max(64).optional(),
  processingStatus: z.enum(documentProcessingStatusEnum.enumValues).optional(),
  approvalStatus: z.enum(documentApprovalStatusEnum.enumValues).optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export const listDocumentChunksQuerySchema = paginationQuerySchema;

export const knowledgeSearchRequestSchema = z
  .object({
    query: z.string().trim().min(1).max(1000),
    topK: z.coerce.number().int().min(1).max(20).optional(),
  })
  .strict();

export type ListKnowledgeDocumentsQuery = z.infer<
  typeof listKnowledgeDocumentsQuerySchema
>;
export type ListDocumentChunksQuery = z.infer<
  typeof listDocumentChunksQuerySchema
>;

