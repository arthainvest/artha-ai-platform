import { z } from "zod";
import {
  normalizeMonetaryAmount,
  toMinorUnits,
} from "@/modules/leads/lead.schemas";

export const AI_INTENTS = [
  "greeting",
  "product_inquiry",
  "investment_information",
  "insurance_information",
  "account_information",
  "lead_creation",
  "lead_update",
  "appointment_request",
  "follow_up_request",
  "complaint",
  "human_agent_request",
  "unrelated",
  "unknown",
] as const;

export type AiIntent = (typeof AI_INTENTS)[number];

export const intentClassificationSchema = z
  .object({
    intent: z.enum(AI_INTENTS),
    confidence: z.number().min(0).max(1),
    explanation: z.string().trim().min(1).max(400),
    requiresHuman: z.boolean(),
    suggestedNextAction: z.string().trim().min(1).max(200),
  })
  .strict();

const extractedMoneySchema = z
  .union([z.string(), z.number()])
  .transform((val, ctx) => {
    const normalized = normalizeMonetaryAmount(val);
    if (normalized === null) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid monetary amount",
      });
      return z.NEVER;
    }
    return normalized;
  })
  .nullish();

const leadExtractionBaseSchema = z
  .object({
    customerName: z.string().trim().min(1).max(120).nullish(),
    email: z.string().trim().email().nullish(),
    phone: z.string().trim().min(7).max(20).nullish(),
    productInterest: z.string().trim().max(120).nullish(),
    investmentHorizon: z.string().trim().max(120).nullish(),
    budgetMin: extractedMoneySchema,
    budgetMax: extractedMoneySchema,
    budgetCurrency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    requirements: z.string().trim().max(1000).nullish(),
    followUpPreference: z.string().trim().max(200).nullish(),
    // Model extraction may never self-assign advisor_verified provenance
    provenance: z
      .enum(["customer_stated", "ai_extracted", "unverified"])
      .default("ai_extracted"),
  })
  .strict();

export const leadExtractionSchema = leadExtractionBaseSchema.superRefine(
  (data, ctx) => {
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
  }
);

export const proposeLeadUpdateArgsSchema = leadExtractionBaseSchema
  .omit({ provenance: true })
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

export const ALLOWED_AI_TOOL_NAMES = [
  "get_conversation_summary",
  "get_contact_summary",
  "get_lead_summary",
  "propose_lead_update",
  "propose_follow_up_task",
  "request_human_handoff",
] as const;

export type AiToolName = (typeof ALLOWED_AI_TOOL_NAMES)[number];

export const proposedToolCallSchema = z
  .object({
    tool: z.enum(ALLOWED_AI_TOOL_NAMES),
    arguments: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export const escalationSignalSchema = z
  .object({
    shouldEscalate: z.boolean(),
    reason: z.string().trim().max(400).optional(),
    category: z
      .enum([
        "human_request",
        "complaint",
        "investment_advice",
        "insurance_suitability",
        "low_confidence",
        "safety_boundary",
        "insufficient_info",
      ])
      .optional(),
  })
  .strict();

export const aiModelStructuredOutputSchema = z
  .object({
    reply: z.string().trim().min(1).max(8000),
    intent: intentClassificationSchema,
    extractedLead: leadExtractionSchema.optional(),
    proposedTools: z.array(proposedToolCallSchema).max(5).default([]),
    citations: z.array(z.string().trim().min(1).max(32)).max(20).default([]),
    escalation: escalationSignalSchema.default({ shouldEscalate: false }),
  })
  .strict();

export const processConversationAiRequestSchema = z
  .object({
    idempotencyKey: z.string().trim().min(4).max(160).optional(),
    autoPersistReply: z.boolean().default(true),
  })
  .strict()
  .default({ autoPersistReply: true });

export const agentConfigurationSchema = z
  .object({
    temperature: z.number().min(0).max(1).default(0.2),
    maxTokens: z.number().int().min(128).max(4096).default(1024),
    contextMessageLimit: z.number().int().min(1).max(50).optional(),
    confidenceThreshold: z.number().min(0).max(1).optional(),
  })
  .passthrough();

export type IntentClassification = z.infer<typeof intentClassificationSchema>;
export type LeadExtractionProposal = z.infer<typeof leadExtractionSchema>;
export type ProposedToolCall = z.infer<typeof proposedToolCallSchema>;
export type AiModelStructuredOutput = z.infer<
  typeof aiModelStructuredOutputSchema
>;
export type ProcessConversationAiRequest = z.infer<
  typeof processConversationAiRequestSchema
>;

