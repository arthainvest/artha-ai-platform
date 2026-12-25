import { z } from "zod";
import { priorityEnum } from "@/db/schema/enums";

export const SUPPORTED_AUTOMATION_ACTIONS = [
  "create_follow_up_task",
  "assign_lead",
  "assign_conversation",
  "add_lead_note",
  "update_lead_priority",
  "request_human_handoff",
  "pause_conversation_ai",
  "enqueue_internal_notification",
] as const;

export type AutomationActionType =
  (typeof SUPPORTED_AUTOMATION_ACTIONS)[number];

export const createFollowUpTaskActionSchema = z
  .object({
    type: z.literal("create_follow_up_task"),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(1000).optional(),
    dueInHours: z.number().int().min(1).max(2160).default(24),
    priority: z.enum(priorityEnum.enumValues).default("medium"),
    assignedUserId: z.string().uuid().optional(),
  })
  .strict();

export const assignLeadActionSchema = z
  .object({
    type: z.literal("assign_lead"),
    assignedUserId: z.string().uuid(),
  })
  .strict();

export const assignConversationActionSchema = z
  .object({
    type: z.literal("assign_conversation"),
    assignedUserId: z.string().uuid(),
  })
  .strict();

export const addLeadNoteActionSchema = z
  .object({
    type: z.literal("add_lead_note"),
    description: z.string().trim().min(1).max(2000),
  })
  .strict();

export const updateLeadPriorityActionSchema = z
  .object({
    type: z.literal("update_lead_priority"),
    priority: z.enum(priorityEnum.enumValues),
  })
  .strict();

export const requestHumanHandoffActionSchema = z
  .object({
    type: z.literal("request_human_handoff"),
    reason: z.string().trim().min(3).max(400),
    assignedUserId: z.string().uuid().optional(),
  })
  .strict();

export const pauseConversationAiActionSchema = z
  .object({
    type: z.literal("pause_conversation_ai"),
    reason: z.string().trim().min(3).max(400).optional(),
  })
  .strict();

export const enqueueInternalNotificationActionSchema = z
  .object({
    type: z.literal("enqueue_internal_notification"),
    recipientType: z.enum(["assigned_advisor", "org_admins", "specific_user"]),
    recipientUserId: z.string().uuid().optional(),
    title: z.string().trim().min(2).max(160),
    bodyTemplate: z.string().trim().min(2).max(1000),
    channel: z.enum(["in_app", "email_deferred"]).default("in_app"),
  })
  .strict();

export const automationActionSchema = z.discriminatedUnion("type", [
  createFollowUpTaskActionSchema,
  assignLeadActionSchema,
  assignConversationActionSchema,
  addLeadNoteActionSchema,
  updateLeadPriorityActionSchema,
  requestHumanHandoffActionSchema,
  pauseConversationAiActionSchema,
  enqueueInternalNotificationActionSchema,
]);

export type AutomationActionDefinition = z.infer<typeof automationActionSchema>;

