import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import {
  notificationChannelEnum,
  notificationDeliveryStatusEnum,
} from "@/db/schema/enums";
import { notificationDeliveries } from "@/db/schema/notifications";
import {
  buildPaginationMeta,
  paginationQuerySchema,
  type PaginatedResult,
} from "@/lib/pagination";
import { ValidationError } from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";

export type NotificationDeliveryRecord =
  typeof notificationDeliveries.$inferSelect;

export const listDeliveriesQuerySchema = paginationQuerySchema.extend({
  status: z.enum(notificationDeliveryStatusEnum.enumValues).optional(),
  channel: z.enum(notificationChannelEnum.enumValues).optional(),
  recipientUserId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
});

export async function listNotificationDeliveries(
  ctx: AuthorizedRequestContext,
  rawQuery: unknown,
  db: Database = getDb()
): Promise<PaginatedResult<NotificationDeliveryRecord>> {
  const parsed = listDeliveriesQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const filters = parsed.data;
  const conditions: SQL[] = [
    eq(notificationDeliveries.organizationId, ctx.organization.id),
  ];
  if (filters.status) {
    conditions.push(eq(notificationDeliveries.status, filters.status));
  }
  if (filters.channel) {
    conditions.push(eq(notificationDeliveries.channel, filters.channel));
  }
  if (filters.recipientUserId) {
    conditions.push(
      eq(notificationDeliveries.recipientUserId, filters.recipientUserId)
    );
  }
  if (filters.contactId) {
    conditions.push(eq(notificationDeliveries.contactId, filters.contactId));
  }

  const whereClause = and(...conditions);
  const offset = (filters.page - 1) * filters.limit;

  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(notificationDeliveries)
      .where(whereClause)
      .orderBy(
        desc(notificationDeliveries.createdAt),
        desc(notificationDeliveries.id)
      )
      .limit(filters.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(notificationDeliveries)
      .where(whereClause),
  ]);

  return {
    data: items,
    pagination: buildPaginationMeta(
      filters.page,
      filters.limit,
      totalFrom(countRows)
    ),
  };
}

function totalFrom(rows: Array<{ count: number }>): number {
  return rows[0]?.count ?? 0;
}

