import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { notifications } from "@/db/schema/notifications";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import {
  type DbExecutor,
  recordAuditLog,
  sanitizeAuditMetadata,
} from "@/modules/audit/audit.service";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { findOrganizationMembership } from "@/modules/organizations/organization.repository";
import { isNotificationChannelEnabled } from "./notification.preferences";
import {
  countUnreadNotifications,
  findNotificationForRecipient,
  listRecipientNotificationsPaginated,
  type NotificationRecord,
} from "./notification.repository";
import {
  createInternalNotificationSchema,
  listNotificationsQuerySchema,
  type CreateInternalNotificationInput,
} from "./notification.schemas";

export type { NotificationRecord };

/**
 * Durable, idempotent internal notification creator. Validates active
 * organization membership and respects the recipient's `in_app` preference.
 */
export async function createInternalNotification(
  executor: DbExecutor,
  rawInput: CreateInternalNotificationInput
): Promise<{
  notification: NotificationRecord | null;
  created: boolean;
  suppressedByPreference: boolean;
}> {
  const parsed = createInternalNotificationSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }
  const input = parsed.data;

  if (input.idempotencyKey) {
    const existing = await executor
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.organizationId, input.organizationId),
          eq(notifications.idempotencyKey, input.idempotencyKey)
        )
      )
      .limit(1);
    if (existing[0]) {
      return {
        notification: existing[0],
        created: false,
        suppressedByPreference: false,
      };
    }
  }

  const membership = await findOrganizationMembership(
    executor as Database,
    input.organizationId,
    input.recipientUserId
  );
  if (!membership || membership.status !== "active") {
    throw new ValidationError(
      "Notification recipient must be an active organization member"
    );
  }

  const inAppEnabled = await isNotificationChannelEnabled(
    executor,
    input.organizationId,
    input.recipientUserId,
    input.notificationType,
    "in_app"
  );
  if (!inAppEnabled) {
    return {
      notification: null,
      created: false,
      suppressedByPreference: true,
    };
  }

  const safeMeta = sanitizeAuditMetadata(input.metadata);
  const now = new Date();
  let createdRecord: NotificationRecord;

  if (input.idempotencyKey) {
    const inserted = await executor
      .insert(notifications)
      .values({
        organizationId: input.organizationId,
        recipientUserId: input.recipientUserId,
        notificationType: input.notificationType,
        title: input.title,
        body: input.body,
        resourceType: input.resourceType ?? null,
        resourceId: input.resourceId ?? null,
        priority: input.priority,
        metadata: safeMeta,
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
      })
      .onConflictDoNothing({
        target: [notifications.organizationId, notifications.idempotencyKey],
        where: sql`${notifications.idempotencyKey} IS NOT NULL`,
      })
      .returning();

    if (!inserted[0]) {
      const existing = await executor
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.organizationId, input.organizationId),
            eq(notifications.idempotencyKey, input.idempotencyKey)
          )
        )
        .limit(1);
      if (existing[0]) {
        return {
          notification: existing[0],
          created: false,
          suppressedByPreference: false,
        };
      }
    }
    createdRecord = inserted[0]!;
  } else {
    const rows = await executor
      .insert(notifications)
      .values({
        organizationId: input.organizationId,
        recipientUserId: input.recipientUserId,
        notificationType: input.notificationType,
        title: input.title,
        body: input.body,
        resourceType: input.resourceType ?? null,
        resourceId: input.resourceId ?? null,
        priority: input.priority,
        metadata: safeMeta,
        createdAt: now,
      })
      .returning();
    createdRecord = rows[0]!;
  }

  await recordAuditLog(executor, {
    organizationId: input.organizationId,
    actorUserId: null,
    action: "notification_created",
    resourceType: "notification",
    resourceId: createdRecord.id,
    metadata: {
      notificationType: createdRecord.notificationType,
      recipientUserId: createdRecord.recipientUserId,
      resourceType: createdRecord.resourceType,
      resourceId: createdRecord.resourceId,
    },
  });

  await publishDomainEvent(executor, {
    organizationId: input.organizationId,
    eventType: "notification.created",
    aggregateType: "notification",
    aggregateId: createdRecord.id,
    payload: {
      notificationId: createdRecord.id,
      recipientUserId: createdRecord.recipientUserId,
      notificationType: createdRecord.notificationType,
    },
    actorType: "system",
    actorUserId: null,
    origin: "api",
  });

  return {
    notification: createdRecord,
    created: true,
    suppressedByPreference: false,
  };
}

export async function listUserNotifications(
  ctx: AuthorizedRequestContext,
  rawQuery: unknown,
  db: Database = getDb()
): Promise<PaginatedResult<NotificationRecord>> {
  const parsed = listNotificationsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const { items, total } = await listRecipientNotificationsPaginated(
    db,
    ctx.organization.id,
    ctx.user.id,
    parsed.data
  );
  return {
    data: items,
    pagination: buildPaginationMeta(parsed.data.page, parsed.data.limit, total),
  };
}

export async function getUnreadNotificationCount(
  ctx: AuthorizedRequestContext,
  db: Database = getDb()
): Promise<number> {
  return countUnreadNotifications(db, ctx.organization.id, ctx.user.id);
}

export async function markNotificationRead(
  ctx: AuthorizedRequestContext,
  notificationId: string,
  db: Database = getDb()
): Promise<NotificationRecord> {
  const idParsed = z.string().uuid().safeParse(notificationId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid notification ID");
  }

  const existing = await findNotificationForRecipient(
    db,
    ctx.organization.id,
    ctx.user.id,
    idParsed.data
  );
  if (!existing) {
    throw new NotFoundError("Notification not found");
  }
  if (existing.readAt) {
    return existing;
  }

  const now = new Date();
  const updated = await db
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.organizationId, ctx.organization.id),
        eq(notifications.recipientUserId, ctx.user.id),
        eq(notifications.id, existing.id),
        isNull(notifications.readAt)
      )
    )
    .returning();

  return updated[0] ?? { ...existing, readAt: now };
}

export async function markAllNotificationsRead(
  ctx: AuthorizedRequestContext,
  db: Database = getDb()
): Promise<{ updatedCount: number }> {
  const now = new Date();
  const updated = await db
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.organizationId, ctx.organization.id),
        eq(notifications.recipientUserId, ctx.user.id),
        isNull(notifications.readAt),
        isNull(notifications.archivedAt)
      )
    )
    .returning({ id: notifications.id });

  return { updatedCount: updated.length };
}

export async function archiveNotification(
  ctx: AuthorizedRequestContext,
  notificationId: string,
  db: Database = getDb()
): Promise<NotificationRecord> {
  const idParsed = z.string().uuid().safeParse(notificationId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid notification ID");
  }

  const existing = await findNotificationForRecipient(
    db,
    ctx.organization.id,
    ctx.user.id,
    idParsed.data
  );
  if (!existing) {
    throw new NotFoundError("Notification not found");
  }
  if (existing.archivedAt) {
    return existing;
  }

  const now = new Date();
  const updated = await db
    .update(notifications)
    .set({ archivedAt: now })
    .where(
      and(
        eq(notifications.organizationId, ctx.organization.id),
        eq(notifications.recipientUserId, ctx.user.id),
        eq(notifications.id, existing.id),
        isNull(notifications.archivedAt)
      )
    )
    .returning();

  return updated[0] ?? { ...existing, archivedAt: now };
}

