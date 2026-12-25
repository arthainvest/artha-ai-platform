import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import type { Database } from "@/db";
import { notifications } from "@/db/schema/notifications";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type { ListNotificationsQuery } from "./notification.schemas";

export type NotificationRecord = typeof notifications.$inferSelect;

export async function findNotificationForRecipient(
  executor: DbExecutor,
  organizationId: string,
  recipientUserId: string,
  notificationId: string
): Promise<NotificationRecord | null> {
  const rows = await executor
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.organizationId, organizationId),
        eq(notifications.recipientUserId, recipientUserId),
        eq(notifications.id, notificationId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function listRecipientNotificationsPaginated(
  db: Database,
  organizationId: string,
  recipientUserId: string,
  filters: ListNotificationsQuery
): Promise<{ items: NotificationRecord[]; total: number }> {
  const conditions: SQL[] = [
    eq(notifications.organizationId, organizationId),
    eq(notifications.recipientUserId, recipientUserId),
  ];

  if (!filters.includeArchived) {
    conditions.push(isNull(notifications.archivedAt));
  }
  if (filters.unreadOnly) {
    conditions.push(isNull(notifications.readAt));
  }
  if (filters.notificationType) {
    conditions.push(eq(notifications.notificationType, filters.notificationType));
  }
  if (filters.priority) {
    conditions.push(eq(notifications.priority, filters.priority));
  }

  const whereClause = and(...conditions);
  const offset = (filters.page - 1) * filters.limit;

  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(whereClause)
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(filters.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(whereClause),
  ]);

  return {
    items,
    total: countRows[0]?.count ?? 0,
  };
}

export async function countUnreadNotifications(
  db: Database,
  organizationId: string,
  recipientUserId: string
): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(
      and(
        eq(notifications.organizationId, organizationId),
        eq(notifications.recipientUserId, recipientUserId),
        isNull(notifications.readAt),
        isNull(notifications.archivedAt)
      )
    );
  return rows[0]?.count ?? 0;
}

