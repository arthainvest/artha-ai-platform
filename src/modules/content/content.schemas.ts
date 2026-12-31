import { z } from "zod";

export const CONTENT_TYPES = [
  "linkedin_post",
  "instagram_caption",
  "facebook_post",
  "whatsapp_educational_draft",
  "email_newsletter_draft",
  "educational_article",
  "investor_awareness_post",
  "professional_introduction",
  "faq_draft",
  "website_section_copy",
  "reel_script",
  "festival_greeting",
  "educational_carousel",
] as const;

export const CHANNEL_TYPES = [
  "website",
  "whatsapp",
  "instagram",
  "messenger",
  "email",
  "other",
] as const;

export const CONTENT_PROJECT_STATUSES = [
  "draft",
  "generating",
  "generation_failed",
  "ready_for_compliance_review",
  "archived",
] as const;

export const VERTICAL_TYPES = [
  "mfd",
  "insurance",
  "wealth",
  "financial_planning",
  "ca",
  "loan_dsa",
] as const;

export const contentIdParamSchema = z.string().uuid("Invalid content project ID");

export const createContentProjectSchema = z.object({
  title: z.string().trim().min(2).max(200),
  contentType: z.enum(CONTENT_TYPES),
  targetChannel: z.enum(CHANNEL_TYPES).default("website"),
  language: z.string().trim().min(2).max(16).default("en"),
  topic: z.string().trim().min(2).max(500).optional(),
  audience: z.string().trim().max(240).optional(),
  templateIdOrKey: z.string().trim().min(2).max(120).optional(),
  initialBodyText: z.string().trim().max(20000).optional(),
  callToAction: z.string().trim().max(300).optional(),
});

export const updateContentProjectSchema = z.object({
  expectedRevision: z.number().int().min(1),
  title: z.string().trim().min(2).max(200).optional(),
  targetChannel: z.enum(CHANNEL_TYPES).optional(),
  language: z.string().trim().min(2).max(16).optional(),
  topic: z.string().trim().min(2).max(500).optional(),
  audience: z.string().trim().max(240).nullable().optional(),
  bodyText: z.string().trim().min(1).max(20000).optional(),
  callToAction: z.string().trim().max(300).nullable().optional(),
  changeSummary: z.string().trim().max(500).optional(),
  advanceToComplianceReview: z.boolean().optional(),
});

export const generateContentSchema = z.object({
  topic: z.string().trim().min(2).max(500).optional(),
  audience: z.string().trim().max(240).optional(),
  templateIdOrKey: z.string().trim().min(2).max(120).optional(),
  templateVariables: z.record(z.string(), z.string().max(500)).optional(),
  tone: z.string().trim().max(120).optional(),
  additionalInstructions: z.string().trim().max(1500).optional(),
  includeKnowledge: z.boolean().default(true),
  knowledgeQuery: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

export const regenerateContentSchema = generateContentSchema.extend({
  parentVersionId: z.string().uuid().optional(),
});

export const listContentProjectsQuerySchema = z.object({
  status: z.enum(CONTENT_PROJECT_STATUSES).optional(),
  contentType: z.enum(CONTENT_TYPES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const exportContentQuerySchema = z.object({
  format: z.enum(["text", "markdown", "json"]).default("markdown"),
  versionNumber: z.coerce.number().int().min(1).optional(),
  exportMode: z
    .enum(["internal_draft", "authorized_publication"])
    .default("internal_draft"),
});

export const createContentTemplateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80).default("investor_education"),
  vertical: z.enum(VERTICAL_TYPES).default("mfd"),
  contentType: z.enum(CONTENT_TYPES),
  allowedVariables: z.array(z.string().trim().min(1).max(64)).max(20).default([]),
  promptTemplate: z.string().trim().min(10).max(4000),
});
