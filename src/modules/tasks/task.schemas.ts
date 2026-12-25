import { z } from "zod";
import {
  priorityEnum,
  taskReminderTypeEnum,
  taskStatusEnum,
} from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export type TaskPriority = (typeof priorityEnum.enumValues)[number];
export type TaskReminderType = (typeof taskReminderTypeEnum.enumValues)[number];

export const TASK_SOURCES = ["manual", "automation", "ai_proposed"] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

export const DEFAULT_REMINDER_OFFSETS: readonly TaskReminderType[] = [
  "24h_before",
  "1h_before",
  "at_due",
];

export const createTaskSchema = z
  .object({
    contactId: z.string().uuid("Invalid contactId"),
    leadId: z.string().uuid("Invalid leadId").nullish(),
    assignedUserId: z.string().uuid("Invalid assignedUserId").nullish(),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(2000).nullish(),
    dueAt: z.coerce.date(),
    priority: z.enum(priorityEnum.enumValues).default("medium"),
    reminderOffsets: z
      .array(z.enum(taskReminderTypeEnum.enumValues))
      .max(3)
      .optional(),
  })
  .strict();

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const listTasksQuerySchema = paginationQuerySchema.extend({
  status: z.enum(taskStatusEnum.enumValues).optional(),
  priority: z.enum(priorityEnum.enumValues).optional(),
  assignedUserId: z.string().uuid().optional(),
  assignedToMe: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  contactId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  dueFrom: z.coerce.date().optional(),
  dueTo: z.coerce.date().optional(),
  overdue: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  upcoming: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  search: z.string().trim().min(1).max(100).optional(),
  source: z.enum(TASK_SOURCES).optional(),
});

export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    priority: z.enum(priorityEnum.enumValues).optional(),
    status: z.enum(["pending", "in_progress"]).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.priority !== undefined ||
      data.status !== undefined,
    "At least one updatable field must be provided"
  );

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const assignTaskSchema = z
  .object({
    assignedUserId: z.string().uuid("Invalid assignedUserId").nullable(),
  })
  .strict();

export const completeTaskSchema = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict()
  .default({});

export const cancelTaskSchema = z
  .object({
    reason: z.string().trim().min(2).max(500),
  })
  .strict();

export const rescheduleTaskSchema = z
  .object({
    dueAt: z.coerce.date(),
    reminderOffsets: z
      .array(z.enum(taskReminderTypeEnum.enumValues))
      .max(3)
      .optional(),
  })
  .strict();

