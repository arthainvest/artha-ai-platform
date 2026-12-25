import { z } from "zod";
import {
  automationRuleStatusEnum,
  automationRunStatusEnum,
} from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";
import {
  AUTOMATION_TRIGGER_ELIGIBLE_EVENTS,
  IMPLEMENTED_EVENT_TYPES,
} from "@/modules/events/event.types";
import {
  type AutomationActionDefinition,
  automationActionSchema,
} from "./actions/action.schemas";
import {
  ALLOWED_CONDITION_FIELDS,
  conditionDefinitionSchema,
} from "./conditions/condition.schemas";

export type AutomationRuleStatus =
  (typeof automationRuleStatusEnum.enumValues)[number];
export type AutomationRunStatus =
  (typeof automationRunStatusEnum.enumValues)[number];

export const automationIdParamSchema = z
  .string()
  .uuid("Invalid automation rule ID format");
export const runIdParamSchema = z
  .string()
  .uuid("Invalid automation run ID format");

export const eventTriggerConfigSchema = z
  .object({
    eventType: z.enum(AUTOMATION_TRIGGER_ELIGIBLE_EVENTS),
  })
  .strict();

export const manualTriggerConfigSchema = z.object({}).strict();

export const scheduledTriggerConfigSchema = z
  .object({
    scheduleKind: z.enum(["once", "interval_minutes"]),
    runAt: z.coerce.date().optional(),
    intervalMinutes: z.number().int().min(15).max(43200).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.scheduleKind === "once" && !val.runAt) {
      ctx.addIssue({
        code: "custom",
        path: ["runAt"],
        message: "runAt is required for one-time scheduled triggers",
      });
    }
    if (val.scheduleKind === "interval_minutes" && !val.intervalMinutes) {
      ctx.addIssue({
        code: "custom",
        path: ["intervalMinutes"],
        message:
          "intervalMinutes (15..43200) is required for interval schedules",
      });
    }
  });

export function validateTriggerConfig(
  triggerType: string,
  triggerConfig: unknown
): string | null {
  if (triggerType === "event") {
    const res = eventTriggerConfigSchema.safeParse(triggerConfig);
    return res.success
      ? null
      : res.error.issues.map((i) => i.message).join("; ");
  }
  if (triggerType === "manual") {
    const res = manualTriggerConfigSchema.safeParse(triggerConfig ?? {});
    return res.success
      ? null
      : res.error.issues.map((i) => i.message).join("; ");
  }
  if (triggerType === "scheduled") {
    const res = scheduledTriggerConfigSchema.safeParse(triggerConfig);
    return res.success
      ? null
      : res.error.issues.map((i) => i.message).join("; ");
  }
  return `Unsupported triggerType "${triggerType}"`;
}

export const createAutomationRuleSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).nullish(),
    triggerType: z.enum(["event", "manual", "scheduled"]),
    triggerConfig: z.record(z.string(), z.unknown()).default({}),
    conditions: conditionDefinitionSchema.default({}),
    actions: z.array(automationActionSchema).min(1).max(10),
  })
  .strict()
  .superRefine((data, ctx) => {
    const err = validateTriggerConfig(data.triggerType, data.triggerConfig);
    if (err) {
      ctx.addIssue({
        code: "custom",
        path: ["triggerConfig"],
        message: err,
      });
    }
    if (JSON.stringify(data).length > 32768) {
      ctx.addIssue({
        code: "custom",
        message: "Automation rule configuration exceeds 32 KB limit",
      });
    }
  });

export const updateAutomationRuleSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(1000).nullish(),
    triggerType: z.enum(["event", "manual", "scheduled"]).optional(),
    triggerConfig: z.record(z.string(), z.unknown()).optional(),
    conditions: conditionDefinitionSchema.optional(),
    actions: z.array(automationActionSchema).min(1).max(10).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one updatable field must be provided",
  });

export const dryRunAutomationSchema = z
  .object({
    eventType: z.enum(IMPLEMENTED_EVENT_TYPES).optional(),
    context: z
      .partialRecord(
        z.enum(ALLOWED_CONDITION_FIELDS),
        z.union([z.string(), z.number(), z.boolean(), z.null()])
      )
      .default({}),
  })
  .strict();

export const manualTriggerAutomationSchema = z
  .object({
    idempotencyKey: z.string().trim().min(4).max(160).optional(),
    aggregateType: z
      .enum(["contact", "lead", "conversation", "automation_rule"])
      .default("automation_rule"),
    aggregateId: z.string().uuid().optional(),
    contactId: z.string().uuid().optional(),
    leadId: z.string().uuid().optional(),
    conversationId: z.string().uuid().optional(),
    context: z
      .partialRecord(
        z.enum(ALLOWED_CONDITION_FIELDS),
        z.union([z.string(), z.number(), z.boolean(), z.null()])
      )
      .default({}),
  })
  .strict()
  .default({ aggregateType: "automation_rule", context: {} });

export const listAutomationRulesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(automationRuleStatusEnum.enumValues).optional(),
  triggerType: z.enum(["event", "manual", "scheduled"]).optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export const listAutomationRunsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(automationRunStatusEnum.enumValues).optional(),
});

export type ListAutomationRulesQuery = z.infer<
  typeof listAutomationRulesQuerySchema
>;
export type ListAutomationRunsQuery = z.infer<
  typeof listAutomationRunsQuerySchema
>;

export interface SafeAutomationRule {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  triggerType: string;
  triggerConfig: Record<string, unknown>;
  conditions: Record<string, unknown>;
  actions: AutomationActionDefinition[];
  status: AutomationRuleStatus;
  version: number;
  nextRunAt: Date | null;
  lastScheduledAt: Date | null;
  archivedAt: Date | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafeAutomationRun {
  id: string;
  organizationId: string;
  automationRuleId: string;
  ruleVersion: number;
  triggeringEventId: string | null;
  status: AutomationRunStatus;
  attemptCount: number;
  idempotencyKey: string;
  startedAt: Date | null;
  completedAt: Date | null;
  nextRetryAt: Date | null;
  safeErrorCode: string | null;
  createdAt: Date;
}

