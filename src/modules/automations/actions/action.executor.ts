import { and, eq } from "drizzle-orm";
import type { Database } from "@/db";
import { automationActionRuns } from "@/db/schema";
import { recordLeadActivity } from "@/modules/activities/activity.service";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import {
  findConversationById,
  updateConversationById,
} from "@/modules/conversations/conversation.repository";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { applyHandoffInTransaction } from "@/modules/handoff/handoff.service";
import {
  findLeadById,
  updateLeadById,
} from "@/modules/leads/lead.repository";
import { appendSystemMessageInternal } from "@/modules/messages/message.service";
import { findOrganizationMembership } from "@/modules/organizations/organization.repository";
import { createFollowUpTaskInternal } from "@/modules/tasks/task.service";
import { createInternalNotification } from "@/modules/notifications/notification.service";
import { insertNotificationDelivery } from "@/modules/notifications/delivery/delivery.repository";
import type { AutomationActionDefinition } from "./action.schemas";

export interface AutomationActionExecutionContext {
  organizationId: string;
  ruleId: string;
  ruleVersion: number;
  runId: string;
  correlationId: string;
  causationId: string;
  chainDepth: number;
  authorityUserId: string;
  contactId?: string | null;
  leadId?: string | null;
  conversationId?: string | null;
}

async function assertActiveOrgMember(
  db: Database,
  organizationId: string,
  userId: string
): Promise<void> {
  const membership = await findOrganizationMembership(
    db,
    organizationId,
    userId
  );
  if (!membership || membership.status !== "active") {
    throw new ValidationError(
      "Target assignee is not an active member of this organization"
    );
  }
}

export async function executeAutomationAction(
  db: Database,
  ctx: AutomationActionExecutionContext,
  actionIndex: number,
  action: AutomationActionDefinition
): Promise<{ status: "succeeded" | "skipped"; metadata: Record<string, unknown> }> {
  const actionIdempotencyKey = `${ctx.runId}:action:${actionIndex}`;

  const existing = await db
    .select()
    .from(automationActionRuns)
    .where(
      and(
        eq(automationActionRuns.organizationId, ctx.organizationId),
        eq(automationActionRuns.actionIdempotencyKey, actionIdempotencyKey)
      )
    )
    .limit(1);

  if (existing[0]?.status === "succeeded") {
    return {
      status: "skipped",
      metadata: { reason: "already_succeeded", ...existing[0].resultMetadata },
    };
  }

  const now = new Date();
  let actionRunId = existing[0]?.id;

  if (!actionRunId) {
    const inserted = await db
      .insert(automationActionRuns)
      .values({
        organizationId: ctx.organizationId,
        automationRunId: ctx.runId,
        actionIndex,
        actionType: action.type,
        actionIdempotencyKey,
        status: "running",
        attemptCount: 1,
        startedAt: now,
        createdAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: automationActionRuns.id });
    actionRunId = inserted[0]?.id;
    if (!actionRunId) {
      const refetched = await db
        .select()
        .from(automationActionRuns)
        .where(
          and(
            eq(automationActionRuns.organizationId, ctx.organizationId),
            eq(automationActionRuns.actionIdempotencyKey, actionIdempotencyKey)
          )
        )
        .limit(1);
      if (refetched[0]?.status === "succeeded") {
        return {
          status: "skipped",
          metadata: { reason: "already_succeeded" },
        };
      }
      actionRunId = refetched[0]?.id;
    }
  } else {
    await db
      .update(automationActionRuns)
      .set({
        status: "running",
        attemptCount: (existing[0]?.attemptCount ?? 0) + 1,
        startedAt: now,
      })
      .where(eq(automationActionRuns.id, actionRunId));
  }

  try {
    const resultMetadata = await db.transaction(async (tx) => {
      let meta: Record<string, unknown> = {};

      switch (action.type) {
        case "create_follow_up_task": {
          if (!ctx.contactId) {
            throw new UnprocessableEntityError(
              "create_follow_up_task requires a contactId in event context"
            );
          }
          const dueAt = new Date(
            Date.now() + action.dueInHours * 60 * 60 * 1000
          );
          const { task, created } = await createFollowUpTaskInternal(tx, {
            organizationId: ctx.organizationId,
            contactId: ctx.contactId,
            leadId: ctx.leadId ?? null,
            assignedUserId: action.assignedUserId ?? null,
            title: action.title,
            description: action.description ?? null,
            dueAt,
            priority: action.priority,
            idempotencyKey: actionIdempotencyKey,
            actorUserId: ctx.authorityUserId,
          });
          meta = { taskId: task.id, created };
          break;
        }

        case "assign_lead": {
          if (!ctx.leadId) {
            throw new UnprocessableEntityError(
              "assign_lead requires a leadId in event context"
            );
          }
          await assertActiveOrgMember(
            db,
            ctx.organizationId,
            action.assignedUserId
          );
          const lead = await findLeadById(tx, ctx.organizationId, ctx.leadId);
          if (!lead || lead.archivedAt) {
            throw new NotFoundError("Lead not found");
          }
          if (lead.assignedUserId === action.assignedUserId) {
            meta = { noOp: true, assignedUserId: lead.assignedUserId };
            break;
          }
          await updateLeadById(tx, ctx.organizationId, lead.id, {
            assignedUserId: action.assignedUserId,
          });
          await recordLeadActivity(tx, {
            organizationId: ctx.organizationId,
            leadId: lead.id,
            actorUserId: null,
            activityType: lead.assignedUserId ? "reassigned" : "assigned",
            description: "Lead assigned by automation rule",
            metadata: {
              ruleId: ctx.ruleId,
              newAssigneeId: action.assignedUserId,
            },
          });
          meta = { leadId: lead.id, assignedUserId: action.assignedUserId };
          break;
        }

        case "assign_conversation": {
          if (!ctx.conversationId) {
            throw new UnprocessableEntityError(
              "assign_conversation requires a conversationId in event context"
            );
          }
          await assertActiveOrgMember(
            db,
            ctx.organizationId,
            action.assignedUserId
          );
          const conv = await findConversationById(
            tx,
            ctx.organizationId,
            ctx.conversationId
          );
          if (!conv) {
            throw new NotFoundError("Conversation not found");
          }
          if (conv.assignedUserId === action.assignedUserId) {
            meta = { noOp: true, assignedUserId: conv.assignedUserId };
            break;
          }
          await updateConversationById(tx, ctx.organizationId, conv.id, {
            assignedUserId: action.assignedUserId,
          });
          await appendSystemMessageInternal(tx, {
            organizationId: ctx.organizationId,
            conversationId: conv.id,
            content: "Conversation assigned by automation rule",
            metadata: {
              event: "conversation_assigned",
              ruleId: ctx.ruleId,
              newAssigneeId: action.assignedUserId,
            },
          });
          meta = {
            conversationId: conv.id,
            assignedUserId: action.assignedUserId,
          };
          break;
        }

        case "add_lead_note": {
          if (!ctx.leadId) {
            throw new UnprocessableEntityError(
              "add_lead_note requires a leadId in event context"
            );
          }
          const lead = await findLeadById(tx, ctx.organizationId, ctx.leadId);
          if (!lead || lead.archivedAt) {
            throw new NotFoundError("Lead not found");
          }
          const activity = await recordLeadActivity(tx, {
            organizationId: ctx.organizationId,
            leadId: lead.id,
            actorUserId: null,
            activityType: "note_added",
            description: action.description,
            metadata: { ruleId: ctx.ruleId, source: "automation" },
          });
          meta = { activityId: activity.id, leadId: lead.id };
          break;
        }

        case "update_lead_priority": {
          if (!ctx.leadId) {
            throw new UnprocessableEntityError(
              "update_lead_priority requires a leadId in event context"
            );
          }
          const lead = await findLeadById(tx, ctx.organizationId, ctx.leadId);
          if (!lead || lead.archivedAt) {
            throw new NotFoundError("Lead not found");
          }
          if (lead.priority === action.priority) {
            meta = { noOp: true, priority: lead.priority };
            break;
          }
          await updateLeadById(tx, ctx.organizationId, lead.id, {
            priority: action.priority,
          });
          await recordLeadActivity(tx, {
            organizationId: ctx.organizationId,
            leadId: lead.id,
            actorUserId: null,
            activityType: "lead_updated",
            description: `Priority updated to "${action.priority}" by automation`,
            metadata: { ruleId: ctx.ruleId, priority: action.priority },
          });
          meta = { leadId: lead.id, priority: action.priority };
          break;
        }

        case "request_human_handoff": {
          if (!ctx.conversationId) {
            throw new UnprocessableEntityError(
              "request_human_handoff requires a conversationId in event context"
            );
          }
          const conv = await findConversationById(
            tx,
            ctx.organizationId,
            ctx.conversationId
          );
          if (!conv) {
            throw new NotFoundError("Conversation not found");
          }
          if (conv.status === "closed") {
            throw new UnprocessableEntityError(
              "Cannot hand off a closed conversation"
            );
          }
          if (action.assignedUserId) {
            await assertActiveOrgMember(
              db,
              ctx.organizationId,
              action.assignedUserId
            );
          }
          const targetAssignee =
            action.assignedUserId ?? conv.assignedUserId ?? null;
          if (
            !conv.aiEnabled &&
            conv.status === "waiting_advisor" &&
            conv.assignedUserId === targetAssignee
          ) {
            meta = { noOp: true, conversationId: conv.id };
            break;
          }
          await applyHandoffInTransaction(tx, {
            organizationId: ctx.organizationId,
            actorUserId: ctx.authorityUserId,
            existing: conv,
            targetAssignee,
            reason: action.reason,
          });
          meta = { conversationId: conv.id, handedOff: true };
          break;
        }

        case "pause_conversation_ai": {
          if (!ctx.conversationId) {
            throw new UnprocessableEntityError(
              "pause_conversation_ai requires a conversationId in event context"
            );
          }
          const conv = await findConversationById(
            tx,
            ctx.organizationId,
            ctx.conversationId
          );
          if (!conv) {
            throw new NotFoundError("Conversation not found");
          }
          if (conv.status === "closed") {
            throw new UnprocessableEntityError(
              "Cannot pause AI on a closed conversation"
            );
          }
          if (!conv.aiEnabled) {
            meta = { noOp: true, conversationId: conv.id };
            break;
          }
          await updateConversationById(tx, ctx.organizationId, conv.id, {
            aiEnabled: false,
          });
          await appendSystemMessageInternal(tx, {
            organizationId: ctx.organizationId,
            conversationId: conv.id,
            content: "AI assistance paused by automation rule",
            metadata: {
              event: "ai_paused",
              ruleId: ctx.ruleId,
              ...(action.reason ? { reason: action.reason } : {}),
            },
          });
          meta = { conversationId: conv.id, aiEnabled: false };
          break;
        }

        case "enqueue_internal_notification": {
          if (
            action.recipientType === "specific_user" &&
            !action.recipientUserId
          ) {
            throw new ValidationError(
              "recipientUserId is required when recipientType is specific_user"
            );
          }

          const targetUserId = action.recipientUserId ?? ctx.authorityUserId;
          await assertActiveOrgMember(db, ctx.organizationId, targetUserId);

          const notifResult = await createInternalNotification(tx, {
            organizationId: ctx.organizationId,
            recipientUserId: targetUserId,
            notificationType: "automation_notification",
            title: action.title,
            body: action.bodyTemplate,
            resourceType: "automation_run",
            resourceId: ctx.runId,
            priority: "medium",
            idempotencyKey: actionIdempotencyKey,
            metadata: {
              ruleId: ctx.ruleId,
              runId: ctx.runId,
              recipientType: action.recipientType,
            },
          });

          let deliveryJobId: string | null = null;
          if (action.channel === "email_deferred" && notifResult.notification) {
            const { delivery } = await insertNotificationDelivery(tx, {
              organizationId: ctx.organizationId,
              notificationId: notifResult.notification.id,
              recipientUserId: targetUserId,
              channel: "email",
              purpose: "internal",
              templateKey: "advisor_task_reminder",
              idempotencyKey: `${actionIdempotencyKey}:email`,
              metadata: {
                title: action.title,
                summary: action.bodyTemplate,
                resourceId: ctx.runId,
              },
            });
            deliveryJobId = delivery.id;
          }

          const notifEvent = await publishDomainEvent(tx, {
            organizationId: ctx.organizationId,
            eventType: "notification.requested",
            aggregateType: "automation_run",
            aggregateId: ctx.runId,
            payload: {
              recipientType: action.recipientType,
              recipientUserId: targetUserId,
              notificationId: notifResult.notification?.id ?? null,
              deliveryJobId,
              title: action.title,
              channel: action.channel,
              ruleId: ctx.ruleId,
            },
            actorType: "automation",
            actorUserId: null,
            correlationId: ctx.correlationId,
            causationId: ctx.causationId,
            origin: "automation",
            chainDepth: ctx.chainDepth + 1,
          });
          meta = {
            notificationEventId: notifEvent.id,
            notificationId: notifResult.notification?.id ?? null,
            notificationCreated: notifResult.created,
            suppressedByPreference: notifResult.suppressedByPreference,
            deliveryJobId,
          };
          break;
        }
      }

      if (actionRunId) {
        await tx
          .update(automationActionRuns)
          .set({
            status: "succeeded",
            completedAt: new Date(),
            resultMetadata: meta,
            errorCode: null,
          })
          .where(eq(automationActionRuns.id, actionRunId));
      }

      await recordAuditLog(tx, {
        organizationId: ctx.organizationId,
        actorUserId: null,
        action: "automation_action_completed",
        resourceType: "automation_run",
        resourceId: ctx.runId,
        metadata: {
          ruleId: ctx.ruleId,
          actionIndex,
          actionType: action.type,
        },
      });

      return meta;
    });

    return { status: "succeeded", metadata: resultMetadata };
  } catch (error) {
    const errorCode =
      error instanceof ValidationError || error instanceof UnprocessableEntityError
        ? "PERMANENT_ACTION_ERROR"
        : error instanceof NotFoundError
          ? "RESOURCE_NOT_FOUND"
          : "ACTION_EXECUTION_FAILED";

    if (actionRunId) {
      await db
        .update(automationActionRuns)
        .set({
          status: "failed",
          completedAt: new Date(),
          errorCode,
        })
        .where(eq(automationActionRuns.id, actionRunId));
    }

    await recordAuditLog(db, {
      organizationId: ctx.organizationId,
      actorUserId: null,
      action: "automation_action_failed",
      resourceType: "automation_run",
      resourceId: ctx.runId,
      metadata: {
        ruleId: ctx.ruleId,
        actionIndex,
        actionType: action.type,
        errorCode,
      },
    });

    throw error;
  }
}

