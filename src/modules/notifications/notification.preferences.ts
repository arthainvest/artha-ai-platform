import { and, eq } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import {
  notificationChannelEnum,
  notificationTypeEnum,
} from "@/db/schema/enums";
import { notificationPreferences } from "@/db/schema/notifications";
import { type DbExecutor, recordAuditLog } from "@/modules/audit/audit.service";
import { ValidationError } from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import {
  type NotificationChannel,
  type NotificationType,
  updateNotificationPreferencesSchema,
} from "./notification.schemas";

export type NotificationPreferenceRecord =
  typeof notificationPreferences.$inferSelect;

export interface EffectiveNotificationPreference {
  notificationType: NotificationType;
  channel: NotificationChannel;
  enabled: boolean;
  isDefault: boolean;
}

/**
 * Default channel policy: in-app notifications are enabled by default;
 * external channels (email, whatsapp, sms) are disabled by default until
 * explicitly configured and authorized.
 */
export function getDefaultNotificationPreference(
  _notificationType: NotificationType,
  channel: NotificationChannel
): boolean {
  return channel === "in_app";
}

export async function isNotificationChannelEnabled(
  executor: DbExecutor,
  organizationId: string,
  userId: string,
  notificationType: NotificationType,
  channel: NotificationChannel
): Promise<boolean> {
  const rows = await executor
    .select({ enabled: notificationPreferences.enabled })
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.organizationId, organizationId),
        eq(notificationPreferences.userId, userId),
        eq(notificationPreferences.notificationType, notificationType),
        eq(notificationPreferences.channel, channel)
      )
    )
    .limit(1);

  if (rows[0]) {
    return rows[0].enabled;
  }
  return getDefaultNotificationPreference(notificationType, channel);
}

export async function getUserNotificationPreferences(
  ctx: AuthorizedRequestContext,
  db: Database = getDb()
): Promise<EffectiveNotificationPreference[]> {
  const saved = await db
    .select()
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.organizationId, ctx.organization.id),
        eq(notificationPreferences.userId, ctx.user.id)
      )
    );

  const savedMap = new Map<string, boolean>();
  for (const row of saved) {
    savedMap.set(`${row.notificationType}:${row.channel}`, row.enabled);
  }

  const result: EffectiveNotificationPreference[] = [];
  for (const notificationType of notificationTypeEnum.enumValues) {
    for (const channel of notificationChannelEnum.enumValues) {
      const key = `${notificationType}:${channel}`;
      const explicit = savedMap.get(key);
      result.push({
        notificationType,
        channel,
        enabled:
          explicit !== undefined
            ? explicit
            : getDefaultNotificationPreference(notificationType, channel),
        isDefault: explicit === undefined,
      });
    }
  }

  return result;
}

export async function updateUserNotificationPreferences(
  ctx: AuthorizedRequestContext,
  rawBody: unknown,
  db: Database = getDb()
): Promise<EffectiveNotificationPreference[]> {
  const parsed = updateNotificationPreferencesSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    for (const item of parsed.data.preferences) {
      await tx
        .insert(notificationPreferences)
        .values({
          organizationId: ctx.organization.id,
          userId: ctx.user.id,
          notificationType: item.notificationType,
          channel: item.channel,
          enabled: item.enabled,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            notificationPreferences.organizationId,
            notificationPreferences.userId,
            notificationPreferences.notificationType,
            notificationPreferences.channel,
          ],
          set: {
            enabled: item.enabled,
            updatedAt: now,
          },
        });
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "notification_preferences_updated",
      resourceType: "notification_preference",
      resourceId: ctx.user.id,
      metadata: {
        updatedCount: parsed.data.preferences.length,
      },
    });
  });

  return getUserNotificationPreferences(ctx, db);
}

