import { z } from "zod";
import {
  notificationChannelEnum,
  notificationTypeEnum,
  priorityEnum,
} from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export type NotificationType = (typeof notificationTypeEnum.enumValues)[number];
export type NotificationChannel =
  (typeof notificationChannelEnum.enumValues)[number];
export type NotificationPriority = (typeof priorityEnum.enumValues)[number];

export const listNotificationsQuerySchema = paginationQuerySchema.extend({
  unreadOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  notificationType: z.enum(notificationTypeEnum.enumValues).optional(),
  priority: z.enum(priorityEnum.enumValues).optional(),
});

export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;

export const updateNotificationPreferencesSchema = z
  .object({
    preferences: z
      .array(
        z
          .object({
            notificationType: z.enum(notificationTypeEnum.enumValues),
            channel: z.enum(notificationChannelEnum.enumValues),
            enabled: z.boolean(),
          })
          .strict()
      )
      .min(1)
      .max(40),
  })
  .strict();

export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;

export const createInternalNotificationSchema = z
  .object({
    organizationId: z.string().uuid(),
    recipientUserId: z.string().uuid(),
    notificationType: z.enum(notificationTypeEnum.enumValues),
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(1000),
    resourceType: z.string().trim().max(64).nullish(),
    resourceId: z.string().trim().max(128).nullish(),
    priority: z.enum(priorityEnum.enumValues).default("medium"),
    metadata: z.record(z.string(), z.unknown()).default({}),
    idempotencyKey: z.string().trim().min(1).max(200).nullish(),
  })
  .strict();

export type CreateInternalNotificationInput = z.input<
  typeof createInternalNotificationSchema
>;

