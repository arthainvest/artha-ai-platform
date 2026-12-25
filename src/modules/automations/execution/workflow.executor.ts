import { and, eq } from "drizzle-orm";
import { getEnv } from "@/config/env";
import type { Database } from "@/db";
import { automationRuns } from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/audit.service";
import type { DomainEventRecord } from "@/modules/events/event.repository";
import { findOrganizationById } from "@/modules/organizations/organization.repository";
import { executeAutomationAction } from "../actions/action.executor";
import { automationActionSchema } from "../actions/action.schemas";
import {
  type AutomationRuleRecord,
  findActiveEventRules,
  findAutomationRuleById,
} from "../automation.repository";
import {
  type ConditionContext,
  evaluateConditions,
} from "../conditions/condition.evaluator";
import { classifyWorkflowError, computeRetryDelayMs } from "./workflow.retry";

export interface EventExecutionSummary {
  eventId: string;
  matchedRules: number;
  succeededRuns: number;
  skippedRuns: number;
  retriedRuns: number;
  failedRuns: number;
}

function buildConditionContextFromEvent(
  event: DomainEventRecord
): ConditionContext {
  const payload = event.payload ?? {};
  const nestedContext =
    payload.conditionContext &&
    typeof payload.conditionContext === "object" &&
    !Array.isArray(payload.conditionContext)
      ? (payload.conditionContext as ConditionContext)
      : {};

  return {
    "event.type": event.eventType,
    ...(typeof payload.leadStatus === "string"
      ? { "lead.status": payload.leadStatus }
      : {}),
    ...(typeof payload.priority === "string"
      ? { "lead.priority": payload.priority }
      : {}),
    ...(typeof payload.source === "string"
      ? { "lead.source": payload.source }
      : {}),
    ...(typeof payload.productInterest === "string"
      ? { "lead.productInterest": payload.productInterest }
      : {}),
    ...(typeof payload.assignedUserId === "string"
      ? { "lead.assignedUserId": payload.assignedUserId }
      : {}),
    ...(typeof payload.budgetMin === "string"
      ? { "lead.budgetMin": payload.budgetMin }
      : {}),
    ...(typeof payload.budgetMax === "string"
      ? { "lead.budgetMax": payload.budgetMax }
      : {}),
    ...(typeof payload.lifecycleStatus === "string"
      ? { "contact.lifecycleStatus": payload.lifecycleStatus }
      : {}),
    ...(typeof payload.conversationStatus === "string"
      ? { "conversation.status": payload.conversationStatus }
      : {}),
    ...(typeof payload.channel === "string"
      ? { "conversation.channel": payload.channel }
      : {}),
    ...(typeof payload.aiEnabled === "boolean"
      ? { "conversation.aiEnabled": payload.aiEnabled }
      : {}),
    ...(typeof payload.intent === "string"
      ? { "ai.intent": payload.intent }
      : {}),
    ...(typeof payload.confidence === "number"
      ? { "ai.confidence": payload.confidence }
      : {}),
    ...(typeof payload.requiresHuman === "boolean"
      ? { "ai.requiresHuman": payload.requiresHuman }
      : {}),
    ...nestedContext,
  };
}

function extractEntityIds(event: DomainEventRecord): {
  contactId: string | null;
  leadId: string | null;
  conversationId: string | null;
} {
  const payload = event.payload ?? {};
  const contactId =
    typeof payload.contactId === "string"
      ? payload.contactId
      : event.aggregateType === "contact"
        ? event.aggregateId
        : null;
  const leadId =
    typeof payload.leadId === "string"
      ? payload.leadId
      : event.aggregateType === "lead"
        ? event.aggregateId
        : null;
  const conversationId =
    typeof payload.conversationId === "string"
      ? payload.conversationId
      : event.aggregateType === "conversation"
        ? event.aggregateId
        : null;

  return { contactId, leadId, conversationId };
}

/**
 * Evaluates and executes all matching active automation rules for a claimed
 * domain event, enforcing loop prevention, idempotency, and action-level
 * crash recovery.
 */
export async function processClaimedDomainEvent(
  db: Database,
  event: DomainEventRecord,
  options: { allowRecursiveAutomation?: boolean } = {}
): Promise<EventExecutionSummary> {
  const env = getEnv();
  const summary: EventExecutionSummary = {
    eventId: event.id,
    matchedRules: 0,
    succeededRuns: 0,
    skippedRuns: 0,
    retriedRuns: 0,
    failedRuns: 0,
  };

  if (event.chainDepth > env.AUTOMATION_MAX_CHAIN_DEPTH) {
    return summary;
  }

  // Conservative loop prevention: automation-originated events do not recursively trigger rules
  if (event.origin === "automation" && !options.allowRecursiveAutomation) {
    return summary;
  }

  const org = await findOrganizationById(db, event.organizationId);
  if (!org || org.status !== "active") {
    return summary;
  }

  let candidateRules: AutomationRuleRecord[] = [];
  if (
    event.eventType === "automation.manual_triggered" &&
    typeof event.payload.targetRuleId === "string"
  ) {
    const targeted = await findAutomationRuleById(
      db,
      event.organizationId,
      event.payload.targetRuleId
    );
    if (targeted && targeted.status === "active" && !targeted.archivedAt) {
      candidateRules = [targeted];
    }
  } else {
    const activeEventRules = await findActiveEventRules(
      db,
      event.organizationId,
      "event"
    );
    candidateRules = activeEventRules.filter(
      (r) =>
        (r.triggerConfig as { eventType?: string }).eventType ===
        event.eventType
    );
  }

  const conditionCtx = buildConditionContextFromEvent(event);
  const entities = extractEntityIds(event);

  for (const rule of candidateRules) {
    summary.matchedRules++;

    const idempotencyKey =
      event.eventType === "automation.manual_triggered" &&
      event.correlationId.startsWith("manual:")
        ? `run:${event.correlationId}`
        : `run:${rule.id}:v${rule.version}:${event.id}`;

    const existingRuns = await db
      .select()
      .from(automationRuns)
      .where(
        and(
          eq(automationRuns.organizationId, event.organizationId),
          eq(automationRuns.idempotencyKey, idempotencyKey)
        )
      )
      .limit(1);

    let run = existingRuns[0];
    if (
      run &&
      (run.status === "succeeded" ||
        run.status === "skipped" ||
        run.status === "cancelled")
    ) {
      summary.skippedRuns++;
      continue;
    }

    const now = new Date();
    if (!run) {
      const inserted = await db
        .insert(automationRuns)
        .values({
          organizationId: event.organizationId,
          automationRuleId: rule.id,
          ruleVersion: rule.version,
          ruleSnapshot: {
            name: rule.name,
            triggerType: rule.triggerType,
            triggerConfig: rule.triggerConfig,
            conditions: rule.conditions,
            actions: rule.actions,
          },
          triggeringEventId: event.id,
          status: "running",
          attemptCount: 1,
          triggerEvent: {
            eventId: event.id,
            eventType: event.eventType,
            correlationId: event.correlationId,
          },
          idempotencyKey,
          executionContext: {
            origin: event.origin,
            chainDepth: event.chainDepth,
          },
          startedAt: now,
          createdAt: now,
        })
        .onConflictDoNothing()
        .returning();

      run = inserted[0];
      if (!run) {
        summary.skippedRuns++;
        continue;
      }

      await recordAuditLog(db, {
        organizationId: event.organizationId,
        actorUserId: event.actorUserId ?? null,
        action: "automation_run_started",
        resourceType: "automation_run",
        resourceId: run.id,
        metadata: {
          ruleId: rule.id,
          ruleVersion: rule.version,
          eventType: event.eventType,
        },
      });
    } else {
      await db
        .update(automationRuns)
        .set({
          status: "running",
          attemptCount: run.attemptCount + 1,
          startedAt: run.startedAt ?? now,
        })
        .where(eq(automationRuns.id, run.id));
    }

    const matched = evaluateConditions(rule.conditions, conditionCtx);
    if (!matched) {
      await db
        .update(automationRuns)
        .set({
          status: "skipped",
          completedAt: new Date(),
        })
        .where(eq(automationRuns.id, run.id));
      summary.skippedRuns++;
      continue;
    }

    const rawActions = Array.isArray(rule.actions) ? rule.actions : [];
    const boundedActions = rawActions.slice(0, env.AUTOMATION_MAX_ACTIONS);

    try {
      for (let i = 0; i < boundedActions.length; i++) {
        // Re-check rule is not paused/archived before starting each new action
        const freshRule = await findAutomationRuleById(
          db,
          event.organizationId,
          rule.id
        );
        if (!freshRule || freshRule.status !== "active" || freshRule.archivedAt) {
          await db
            .update(automationRuns)
            .set({
              status: "cancelled",
              completedAt: new Date(),
              safeErrorCode: "RULE_DISABLED_DURING_RUN",
            })
            .where(eq(automationRuns.id, run.id));
          await recordAuditLog(db, {
            organizationId: event.organizationId,
            actorUserId: null,
            action: "automation_run_cancelled",
            resourceType: "automation_run",
            resourceId: run.id,
            metadata: { ruleId: rule.id, actionIndex: i },
          });
          summary.skippedRuns++;
          return summary;
        }

        const parsedAction = automationActionSchema.parse(boundedActions[i]);
        await executeAutomationAction(
          db,
          {
            organizationId: event.organizationId,
            ruleId: rule.id,
            ruleVersion: run.ruleVersion,
            runId: run.id,
            correlationId: event.correlationId,
            causationId: event.id,
            chainDepth: event.chainDepth,
            authorityUserId: rule.updatedBy ?? rule.createdBy ?? event.actorUserId ?? "",
            contactId: entities.contactId,
            leadId: entities.leadId,
            conversationId: entities.conversationId,
          },
          i,
          parsedAction
        );
      }

      await db
        .update(automationRuns)
        .set({
          status: "succeeded",
          completedAt: new Date(),
          safeErrorCode: null,
          errorMessage: null,
        })
        .where(eq(automationRuns.id, run.id));

      await recordAuditLog(db, {
        organizationId: event.organizationId,
        actorUserId: null,
        action: "automation_run_completed",
        resourceType: "automation_run",
        resourceId: run.id,
        metadata: {
          ruleId: rule.id,
          ruleVersion: run.ruleVersion,
          actionCount: boundedActions.length,
        },
      });

      summary.succeededRuns++;
    } catch (error) {
      const classified = classifyWorkflowError(error);
      const currentAttempt = run.attemptCount;
      const canRetry =
        classified.kind === "transient" &&
        currentAttempt < env.AUTOMATION_MAX_ATTEMPTS;

      if (canRetry) {
        const delayMs = computeRetryDelayMs(
          currentAttempt,
          env.AUTOMATION_RETRY_BASE_MS,
          env.AUTOMATION_RETRY_MAX_MS
        );
        const nextRetryAt = new Date(Date.now() + delayMs);
        await db
          .update(automationRuns)
          .set({
            status: "retry_scheduled",
            nextRetryAt,
            safeErrorCode: classified.code,
          })
          .where(eq(automationRuns.id, run.id));

        await recordAuditLog(db, {
          organizationId: event.organizationId,
          actorUserId: null,
          action: "automation_run_retried",
          resourceType: "automation_run",
          resourceId: run.id,
          metadata: {
            ruleId: rule.id,
            attemptCount: currentAttempt,
            errorCode: classified.code,
          },
        });
        summary.retriedRuns++;
      } else {
        await db
          .update(automationRuns)
          .set({
            status: "failed",
            completedAt: new Date(),
            safeErrorCode: classified.code,
          })
          .where(eq(automationRuns.id, run.id));

        await recordAuditLog(db, {
          organizationId: event.organizationId,
          actorUserId: null,
          action: "automation_run_failed",
          resourceType: "automation_run",
          resourceId: run.id,
          metadata: {
            ruleId: rule.id,
            attemptCount: currentAttempt,
            errorCode: classified.code,
          },
        });
        summary.failedRuns++;
      }
    }
  }

  return summary;
}

