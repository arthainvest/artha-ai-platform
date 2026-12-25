import { z } from "zod";

export const ALLOWED_CONDITION_FIELDS = [
  "lead.status",
  "lead.priority",
  "lead.source",
  "lead.productInterest",
  "lead.assignedUserId",
  "lead.budgetMin",
  "lead.budgetMax",
  "contact.lifecycleStatus",
  "conversation.status",
  "conversation.channel",
  "conversation.aiEnabled",
  "ai.intent",
  "ai.confidence",
  "ai.requiresHuman",
  "event.type",
] as const;

export type ConditionField = (typeof ALLOWED_CONDITION_FIELDS)[number];

export const CONDITION_OPERATORS = [
  "equals",
  "not_equals",
  "in",
  "not_in",
  "contains",
  "starts_with",
  "ends_with",
  "greater_than",
  "greater_than_or_equal",
  "less_than",
  "less_than_or_equal",
  "exists",
  "not_exists",
] as const;

export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

const primitiveValueSchema = z.union([
  z.string().max(500),
  z.number().finite(),
  z.boolean(),
]);

const conditionLeafSchema = z
  .object({
    field: z.enum(ALLOWED_CONDITION_FIELDS),
    operator: z.enum(CONDITION_OPERATORS),
    value: z
      .union([primitiveValueSchema, z.array(primitiveValueSchema).max(50)])
      .optional(),
  })
  .strict();

export type ConditionLeaf = z.infer<typeof conditionLeafSchema>;

export type ConditionGroup = {
  all?: ConditionNode[];
  any?: ConditionNode[];
};

export type ConditionNode = ConditionLeaf | ConditionGroup;

const MAX_CONDITION_DEPTH = 5;
const MAX_TOTAL_CONDITIONS = 25;

function validateConditionTree(
  node: unknown,
  depth: number,
  counter: { count: number }
): string | null {
  if (depth > MAX_CONDITION_DEPTH) {
    return `Condition nesting exceeds maximum depth of ${MAX_CONDITION_DEPTH}`;
  }
  if (!node || typeof node !== "object" || Array.isArray(node)) {
    return "Condition node must be an object";
  }

  const obj = node as Record<string, unknown>;
  if (
    Object.prototype.hasOwnProperty.call(obj, "__proto__") ||
    Object.prototype.hasOwnProperty.call(obj, "constructor") ||
    Object.prototype.hasOwnProperty.call(obj, "prototype")
  ) {
    return "Forbidden property name in condition";
  }

  if ("all" in obj || "any" in obj) {
    const keys = Object.keys(obj);
    if (keys.length !== 1) {
      return "Condition group must contain exactly one of 'all' or 'any'";
    }
    const children = obj.all ?? obj.any;
    if (!Array.isArray(children) || children.length === 0) {
      return "Condition group must contain a non-empty array";
    }
    for (const child of children) {
      const err = validateConditionTree(child, depth + 1, counter);
      if (err) {
        return err;
      }
    }
    return null;
  }

  counter.count++;
  if (counter.count > MAX_TOTAL_CONDITIONS) {
    return `Total conditions exceed maximum limit of ${MAX_TOTAL_CONDITIONS}`;
  }

  const parsed = conditionLeafSchema.safeParse(obj);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => i.message).join("; ");
  }

  return null;
}

export const conditionDefinitionSchema = z
  .record(z.string(), z.unknown())
  .superRefine((val, ctx) => {
    if (Object.keys(val).length === 0) {
      return; // Empty condition object means "always match"
    }
    const err = validateConditionTree(val, 1, { count: 0 });
    if (err) {
      ctx.addIssue({ code: "custom", message: err });
    }
  });

