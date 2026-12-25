import {
  normalizeMonetaryAmount,
  toMinorUnits,
} from "@/modules/leads/lead.schemas";
import type {
  ConditionField,
  ConditionGroup,
  ConditionLeaf,
  ConditionNode,
} from "./condition.schemas";

export type ConditionContext = Partial<
  Record<ConditionField, string | number | boolean | null | undefined>
>;

const MONETARY_FIELDS: ReadonlySet<ConditionField> = new Set([
  "lead.budgetMin",
  "lead.budgetMax",
]);

function compareNumericOrMonetary(
  field: ConditionField,
  actual: unknown,
  expected: unknown
): number | null {
  if (MONETARY_FIELDS.has(field)) {
    if (
      (typeof actual !== "string" && typeof actual !== "number") ||
      (typeof expected !== "string" && typeof expected !== "number")
    ) {
      return null;
    }
    const normActual = normalizeMonetaryAmount(actual);
    const normExpected = normalizeMonetaryAmount(expected);
    if (normActual === null || normExpected === null) {
      return null;
    }
    const a = toMinorUnits(normActual);
    const b = toMinorUnits(normExpected);
    return a < b ? -1 : a > b ? 1 : 0;
  }

  if (typeof actual !== "number" || typeof expected !== "number") {
    return null;
  }
  if (!Number.isFinite(actual) || !Number.isFinite(expected)) {
    return null;
  }
  return actual < expected ? -1 : actual > expected ? 1 : 0;
}

function evaluateLeaf(
  leaf: ConditionLeaf,
  ctx: ConditionContext
): boolean {
  const actual = Object.prototype.hasOwnProperty.call(ctx, leaf.field)
    ? ctx[leaf.field]
    : undefined;

  if (leaf.operator === "exists") {
    return actual !== undefined && actual !== null;
  }
  if (leaf.operator === "not_exists") {
    return actual === undefined || actual === null;
  }

  if (actual === undefined || actual === null) {
    return false;
  }

  const expected = leaf.value;

  switch (leaf.operator) {
    case "equals": {
      if (MONETARY_FIELDS.has(leaf.field)) {
        return compareNumericOrMonetary(leaf.field, actual, expected) === 0;
      }
      return typeof actual === typeof expected && actual === expected;
    }
    case "not_equals": {
      if (MONETARY_FIELDS.has(leaf.field)) {
        const cmp = compareNumericOrMonetary(leaf.field, actual, expected);
        return cmp !== null && cmp !== 0;
      }
      return typeof actual === typeof expected && actual !== expected;
    }
    case "in": {
      if (!Array.isArray(expected)) {
        return false;
      }
      return expected.some(
        (item) => typeof item === typeof actual && item === actual
      );
    }
    case "not_in": {
      if (!Array.isArray(expected)) {
        return false;
      }
      return expected.every(
        (item) => typeof item !== typeof actual || item !== actual
      );
    }
    case "contains":
      return (
        typeof actual === "string" &&
        typeof expected === "string" &&
        actual.toLowerCase().includes(expected.toLowerCase())
      );
    case "starts_with":
      return (
        typeof actual === "string" &&
        typeof expected === "string" &&
        actual.toLowerCase().startsWith(expected.toLowerCase())
      );
    case "ends_with":
      return (
        typeof actual === "string" &&
        typeof expected === "string" &&
        actual.toLowerCase().endsWith(expected.toLowerCase())
      );
    case "greater_than": {
      const cmp = compareNumericOrMonetary(leaf.field, actual, expected);
      return cmp !== null && cmp > 0;
    }
    case "greater_than_or_equal": {
      const cmp = compareNumericOrMonetary(leaf.field, actual, expected);
      return cmp !== null && cmp >= 0;
    }
    case "less_than": {
      const cmp = compareNumericOrMonetary(leaf.field, actual, expected);
      return cmp !== null && cmp < 0;
    }
    case "less_than_or_equal": {
      const cmp = compareNumericOrMonetary(leaf.field, actual, expected);
      return cmp !== null && cmp <= 0;
    }
    default:
      return false;
  }
}

export function evaluateConditions(
  definition: Record<string, unknown>,
  ctx: ConditionContext
): boolean {
  if (Object.keys(definition).length === 0) {
    return true;
  }
  return evaluateNode(definition as ConditionNode, ctx);
}

function evaluateNode(node: ConditionNode, ctx: ConditionContext): boolean {
  const group = node as ConditionGroup;
  if (Array.isArray(group.all)) {
    return group.all.every((child) => evaluateNode(child, ctx));
  }
  if (Array.isArray(group.any)) {
    return group.any.some((child) => evaluateNode(child, ctx));
  }
  return evaluateLeaf(node as ConditionLeaf, ctx);
}

