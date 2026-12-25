import { randomUUID } from "node:crypto";
import { getDb, type Database } from "@/db";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import type { AutomationActionDefinition } from "./actions/action.schemas";
import {
  type AutomationRuleRecord,
  type AutomationRunRecord,
  countActiveAutomationRules,
  findAutomationRuleById,
  findAutomationRunById,
  insertAutomationRule,
  listActionRunsForRun,
  listAutomationRulesPaginated,
  listAutomationRunsForRulePaginated,
  updateAutomationRuleById,
} from "./automation.repository";
import {
  automationIdParamSchema,
  createAutomationRuleSchema,
  dryRunAutomationSchema,
  listAutomationRulesQuerySchema,
  listAutomationRunsQuerySchema,
  manualTriggerAutomationSchema,
  runIdParamSchema,
  type SafeAutomationRule,
  type SafeAutomationRun,
  scheduledTriggerConfigSchema,
  updateAutomationRuleSchema,
  validateTriggerConfig,
} from "./automation.schemas";
import {
  type ConditionContext,
  evaluateConditions,
} from "./conditions/condition.evaluator";

const MAX_ACTIVE_RULES_PER_ORG = 100;

export function toSafeAutomationRule(
  row: AutomationRuleRecord
): SafeAutomationRule {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    description: row.description,
    triggerType: row.triggerType,
    triggerConfig: row.triggerConfig,
    conditions: row.conditions,
    actions: row.actions as unknown as AutomationActionDefinition[],
    status: row.status,
    version: row.version,
    nextRunAt: row.nextRunAt,
    lastScheduledAt: row.lastScheduledAt,
    archivedAt: row.archivedAt,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toSafeAutomationRun(
  row: AutomationRunRecord
): SafeAutomationRun {
  return {
    id: row.id,
    organizationId: row.organizationId,
    automationRuleId: row.automationRuleId,
    ruleVersion: row.ruleVersion,
    triggeringEventId: row.triggeringEventId,
    status: row.status,
    attemptCount: row.attemptCount,
    idempotencyKey: row.idempotencyKey,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    nextRetryAt: row.nextRetryAt,
    safeErrorCode: row.safeErrorCode,
    createdAt: row.createdAt,
  };
}

function formatZodIssues(
  issues: { path: PropertyKey[]; message: string }[]
): string {
  return issues
    .map((i) =>
      i.path.length > 0
        ? `${i.path.map(String).join(".")}: ${i.message}`
        : i.message
    )
    .join("; ");
}

function computeInitialNextRunAt(
  triggerType: string,
  triggerConfig: Record<string, unknown>
): Date | null {
  if (triggerType !== "scheduled") {
    return null;
  }
  const parsed = scheduledTriggerConfigSchema.parse(triggerConfig);
  if (parsed.scheduleKind === "once") {
    return parsed.runAt ?? null;
  }
  const intervalMs = (parsed.intervalMinutes ?? 15) * 60 * 1000;
  return new Date(Date.now() + intervalMs);
}

export async function createAutomationRule(
  context: AuthorizedRequestContext,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeAutomationRule> {
  const parsed = createAutomationRuleSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const input = parsed.data;
  const organizationId = context.organization.id;

  const created = await db.transaction(async (tx) => {
    const now = new Date();
    const row = await insertAutomationRule(tx, {
      organizationId,
      name: input.name,
      description: input.description ?? null,
      triggerType: input.triggerType,
      triggerConfig: input.triggerConfig,
      conditions: input.conditions,
      actions: input.actions as unknown as Record<string, unknown>[],
      status: "draft",
      version: 1,
      createdBy: context.user.id,
      updatedBy: context.user.id,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "automation_rule_created",
      resourceType: "automation_rule",
      resourceId: row.id,
      metadata: {
        triggerType: row.triggerType,
        actionCount: input.actions.length,
      },
    });

    return row;
  });

  return toSafeAutomationRule(created);
}

export async function listAutomationRules(
  context: AuthorizedRequestContext,
  rawQuery: Record<string, unknown>,
  db: Database = getDb()
): Promise<PaginatedResult<SafeAutomationRule>> {
  const parsed = listAutomationRulesQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const { rows, total } = await listAutomationRulesPaginated(
    db,
    context.organization.id,
    parsed.data
  );

  return {
    data: rows.map(toSafeAutomationRule),
    pagination: buildPaginationMeta(parsed.data.page, parsed.data.limit, total),
  };
}

export async function getAutomationRuleById(
  context: AuthorizedRequestContext,
  rawRuleId: string,
  db: Database = getDb()
): Promise<SafeAutomationRule> {
  const parsedId = automationIdParamSchema.safeParse(rawRuleId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid automation rule ID format");
  }

  const row = await findAutomationRuleById(
    db,
    context.organization.id,
    parsedId.data
  );
  if (!row) {
    throw new NotFoundError("Automation rule not found");
  }

  return toSafeAutomationRule(row);
}

export async function updateAutomationRule(
  context: AuthorizedRequestContext,
  rawRuleId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeAutomationRule> {
  const parsedId = automationIdParamSchema.safeParse(rawRuleId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid automation rule ID format");
  }

  const parsed = updateAutomationRuleSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const organizationId = context.organization.id;
  const ruleId = parsedId.data;
  const existing = await findAutomationRuleById(db, organizationId, ruleId);
  if (!existing || existing.archivedAt) {
    throw new NotFoundError("Automation rule not found");
  }

  const input = parsed.data;
  const nextTriggerType = input.triggerType ?? existing.triggerType;
  const nextTriggerConfig = input.triggerConfig ?? existing.triggerConfig;
  const triggerErr = validateTriggerConfig(nextTriggerType, nextTriggerConfig);
  if (triggerErr) {
    throw new ValidationError(triggerErr);
  }

  const definitionChanged =
    input.triggerType !== undefined ||
    input.triggerConfig !== undefined ||
    input.conditions !== undefined ||
    input.actions !== undefined;

  const nextVersion =
    existing.status === "active" && definitionChanged
      ? existing.version + 1
      : existing.version;

  const nextRunAt =
    existing.status === "active" &&
    (input.triggerType !== undefined || input.triggerConfig !== undefined)
      ? computeInitialNextRunAt(nextTriggerType, nextTriggerConfig)
      : existing.nextRunAt;

  const updated = await db.transaction(async (tx) => {
    const row = await updateAutomationRuleById(tx, organizationId, ruleId, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined
        ? { description: input.description ?? null }
        : {}),
      ...(input.triggerType !== undefined
        ? { triggerType: input.triggerType }
        : {}),
      ...(input.triggerConfig !== undefined
        ? { triggerConfig: input.triggerConfig }
        : {}),
      ...(input.conditions !== undefined
        ? { conditions: input.conditions }
        : {}),
      ...(input.actions !== undefined
        ? { actions: input.actions as unknown as Record<string, unknown>[] }
        : {}),
      version: nextVersion,
      nextRunAt,
      updatedBy: context.user.id,
    });

    if (!row) {
      throw new NotFoundError("Automation rule not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "automation_rule_updated",
      resourceType: "automation_rule",
      resourceId: row.id,
      metadata: {
        version: row.version,
        updatedFields: Object.keys(input),
      },
    });

    return row;
  });

  return toSafeAutomationRule(updated);
}

export async function activateAutomationRule(
  context: AuthorizedRequestContext,
  rawRuleId: string,
  db: Database = getDb()
): Promise<SafeAutomationRule> {
  const parsedId = automationIdParamSchema.safeParse(rawRuleId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid automation rule ID format");
  }

  const organizationId = context.organization.id;
  const ruleId = parsedId.data;
  const existing = await findAutomationRuleById(db, organizationId, ruleId);
  if (!existing || existing.archivedAt) {
    throw new NotFoundError("Automation rule not found");
  }

  const fullValidation = createAutomationRuleSchema.safeParse({
    name: existing.name,
    description: existing.description,
    triggerType: existing.triggerType,
    triggerConfig: existing.triggerConfig,
    conditions: existing.conditions,
    actions: existing.actions,
  });
  if (!fullValidation.success) {
    throw new UnprocessableEntityError(
      `Rule definition is invalid and cannot be activated: ${formatZodIssues(
        fullValidation.error.issues
      )}`
    );
  }

  if (existing.status === "active") {
    return toSafeAutomationRule(existing);
  }

  const activeCount = await countActiveAutomationRules(db, organizationId);
  if (activeCount >= MAX_ACTIVE_RULES_PER_ORG) {
    throw new UnprocessableEntityError(
      `Active automation rule limit (${MAX_ACTIVE_RULES_PER_ORG}) reached`
    );
  }

  const nextRunAt = computeInitialNextRunAt(
    existing.triggerType,
    existing.triggerConfig
  );

  const activated = await db.transaction(async (tx) => {
    const row = await updateAutomationRuleById(tx, organizationId, ruleId, {
      status: "active",
      nextRunAt,
      updatedBy: context.user.id,
    });
    if (!row) {
      throw new NotFoundError("Automation rule not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "automation_rule_activated",
      resourceType: "automation_rule",
      resourceId: row.id,
      metadata: { version: row.version },
    });

    return row;
  });

  return toSafeAutomationRule(activated);
}

export async function pauseAutomationRule(
  context: AuthorizedRequestContext,
  rawRuleId: string,
  db: Database = getDb()
): Promise<SafeAutomationRule> {
  const parsedId = automationIdParamSchema.safeParse(rawRuleId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid automation rule ID format");
  }

  const organizationId = context.organization.id;
  const ruleId = parsedId.data;
  const existing = await findAutomationRuleById(db, organizationId, ruleId);
  if (!existing || existing.archivedAt) {
    throw new NotFoundError("Automation rule not found");
  }

  if (existing.status === "paused") {
    return toSafeAutomationRule(existing);
  }

  const paused = await db.transaction(async (tx) => {
    const row = await updateAutomationRuleById(tx, organizationId, ruleId, {
      status: "paused",
      nextRunAt: null,
      updatedBy: context.user.id,
    });
    if (!row) {
      throw new NotFoundError("Automation rule not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "automation_rule_paused",
      resourceType: "automation_rule",
      resourceId: row.id,
      metadata: { version: row.version },
    });

    return row;
  });

  return toSafeAutomationRule(paused);
}

export async function archiveAutomationRule(
  context: AuthorizedRequestContext,
  rawRuleId: string,
  db: Database = getDb()
): Promise<SafeAutomationRule> {
  const parsedId = automationIdParamSchema.safeParse(rawRuleId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid automation rule ID format");
  }

  const organizationId = context.organization.id;
  const ruleId = parsedId.data;
  const existing = await findAutomationRuleById(db, organizationId, ruleId);
  if (!existing) {
    throw new NotFoundError("Automation rule not found");
  }
  if (existing.archivedAt) {
    return toSafeAutomationRule(existing);
  }

  const archived = await db.transaction(async (tx) => {
    const row = await updateAutomationRuleById(tx, organizationId, ruleId, {
      status: "archived",
      archivedAt: new Date(),
      nextRunAt: null,
      updatedBy: context.user.id,
    });
    if (!row) {
      throw new NotFoundError("Automation rule not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "automation_rule_archived",
      resourceType: "automation_rule",
      resourceId: row.id,
      metadata: { version: row.version },
    });

    return row;
  });

  return toSafeAutomationRule(archived);
}

/**
 * Simulates rule evaluation without any database writes, task creation,
 * notifications, or event publication.
 */
export async function dryRunAutomationRule(
  context: AuthorizedRequestContext,
  rawRuleId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<{
  simulation: true;
  ruleId: string;
  ruleVersion: number;
  triggerMatched: boolean;
  conditionsMatched: boolean;
  wouldExecuteActions: AutomationActionDefinition[];
}> {
  const parsedId = automationIdParamSchema.safeParse(rawRuleId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid automation rule ID format");
  }

  const parsedInput = dryRunAutomationSchema.safeParse(rawInput ?? {});
  if (!parsedInput.success) {
    throw new ValidationError(formatZodIssues(parsedInput.error.issues));
  }

  const rule = await findAutomationRuleById(
    db,
    context.organization.id,
    parsedId.data
  );
  if (!rule || rule.archivedAt) {
    throw new NotFoundError("Automation rule not found");
  }

  const validation = createAutomationRuleSchema.safeParse({
    name: rule.name,
    description: rule.description,
    triggerType: rule.triggerType,
    triggerConfig: rule.triggerConfig,
    conditions: rule.conditions,
    actions: rule.actions,
  });
  if (!validation.success) {
    throw new ValidationError(formatZodIssues(validation.error.issues));
  }

  let triggerMatched = true;
  if (rule.triggerType === "event") {
    const expectedEvent = (rule.triggerConfig as { eventType?: string })
      .eventType;
    triggerMatched =
      !parsedInput.data.eventType ||
      parsedInput.data.eventType === expectedEvent;
  }

  const evalCtx: ConditionContext = {
    ...parsedInput.data.context,
    ...(parsedInput.data.eventType
      ? { "event.type": parsedInput.data.eventType }
      : {}),
  };

  const conditionsMatched =
    triggerMatched && evaluateConditions(rule.conditions, evalCtx);

  return {
    simulation: true,
    ruleId: rule.id,
    ruleVersion: rule.version,
    triggerMatched,
    conditionsMatched,
    wouldExecuteActions: conditionsMatched ? validation.data.actions : [],
  };
}

export async function triggerAutomationRuleManually(
  context: AuthorizedRequestContext,
  rawRuleId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<{ eventId: string; ruleId: string }> {
  const parsedId = automationIdParamSchema.safeParse(rawRuleId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid automation rule ID format");
  }

  const parsedInput = manualTriggerAutomationSchema.safeParse(rawInput ?? {});
  if (!parsedInput.success) {
    throw new ValidationError(formatZodIssues(parsedInput.error.issues));
  }

  const organizationId = context.organization.id;
  const rule = await findAutomationRuleById(
    db,
    organizationId,
    parsedId.data
  );
  if (!rule || rule.archivedAt) {
    throw new NotFoundError("Automation rule not found");
  }
  if (rule.status !== "active") {
    throw new UnprocessableEntityError(
      "Only active automation rules can be manually triggered"
    );
  }

  const input = parsedInput.data;
  const correlationId = input.idempotencyKey
    ? `manual:${rule.id}:${input.idempotencyKey}`
    : randomUUID();

  const event = await db.transaction(async (tx) =>
    publishDomainEvent(tx, {
      organizationId,
      eventType: "automation.manual_triggered",
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId ?? rule.id,
      payload: {
        targetRuleId: rule.id,
        contactId: input.contactId ?? null,
        leadId: input.leadId ?? null,
        conversationId: input.conversationId ?? null,
        conditionContext: input.context,
      },
      actorType: "user",
      actorUserId: context.user.id,
      correlationId,
      origin: "api",
      chainDepth: 0,
    })
  );

  return { eventId: event.id, ruleId: rule.id };
}

export async function listAutomationRuleRuns(
  context: AuthorizedRequestContext,
  rawRuleId: string,
  rawQuery: Record<string, unknown>,
  db: Database = getDb()
): Promise<PaginatedResult<SafeAutomationRun>> {
  const parsedId = automationIdParamSchema.safeParse(rawRuleId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid automation rule ID format");
  }

  const parsedQuery = listAutomationRunsQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    throw new ValidationError(formatZodIssues(parsedQuery.error.issues));
  }

  const rule = await findAutomationRuleById(
    db,
    context.organization.id,
    parsedId.data
  );
  if (!rule) {
    throw new NotFoundError("Automation rule not found");
  }

  const { rows, total } = await listAutomationRunsForRulePaginated(
    db,
    context.organization.id,
    rule.id,
    parsedQuery.data
  );

  return {
    data: rows.map(toSafeAutomationRun),
    pagination: buildPaginationMeta(
      parsedQuery.data.page,
      parsedQuery.data.limit,
      total
    ),
  };
}

export async function getAutomationRunDetails(
  context: AuthorizedRequestContext,
  rawRunId: string,
  db: Database = getDb()
): Promise<{
  run: SafeAutomationRun;
  actions: Awaited<ReturnType<typeof listActionRunsForRun>>;
}> {
  const parsedId = runIdParamSchema.safeParse(rawRunId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid automation run ID format");
  }

  const run = await findAutomationRunById(
    db,
    context.organization.id,
    parsedId.data
  );
  if (!run) {
    throw new NotFoundError("Automation run not found");
  }

  const actions = await listActionRunsForRun(
    db,
    context.organization.id,
    run.id
  );

  return {
    run: toSafeAutomationRun(run),
    actions,
  };
}

