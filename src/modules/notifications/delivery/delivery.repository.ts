import { and, eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { notificationDeliveries } from "@/db/schema/notifications";
import type { DbExecutor } from "@/modules/audit/audit.service";

export type NotificationDeliveryRecord =
  typeof notificationDeliveries.$inferSelect;

export async function insertNotificationDelivery(
  executor: DbExecutor,
  input: {
    organizationId: string;
    notificationId?: string | null;
    recipientUserId?: string | null;
    contactId?: string | null;
    channel: "in_app" | "email" | "whatsapp" | "sms";
    purpose: "service" | "marketing" | "internal";
    templateKey: string;
    templateVersion?: number;
    idempotencyKey: string;
    provider?: string;
    scheduledAt?: Date;
    metadata?: Record<string, unknown>;
  }
): Promise<{ delivery: NotificationDeliveryRecord; created: boolean }> {
  const existing = await executor
    .select()
    .from(notificationDeliveries)
    .where(
      and(
        eq(notificationDeliveries.organizationId, input.organizationId),
        eq(notificationDeliveries.idempotencyKey, input.idempotencyKey)
      )
    )
    .limit(1);

  if (existing[0]) {
    return { delivery: existing[0], created: false };
  }

  const now = new Date();
  const inserted = await executor
    .insert(notificationDeliveries)
    .values({
      organizationId: input.organizationId,
      notificationId: input.notificationId ?? null,
      recipientUserId: input.recipientUserId ?? null,
      contactId: input.contactId ?? null,
      channel: input.channel,
      purpose: input.purpose,
      templateKey: input.templateKey,
      templateVersion: input.templateVersion ?? 1,
      status: "pending",
      attemptCount: 0,
      idempotencyKey: input.idempotencyKey,
      provider: input.provider ?? "disabled",
      scheduledAt: input.scheduledAt ?? now,
      metadata: input.metadata ?? {},
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [
        notificationDeliveries.organizationId,
        notificationDeliveries.idempotencyKey,
      ],
    })
    .returning();

  if (!inserted[0]) {
    const refetched = await executor
      .select()
      .from(notificationDeliveries)
      .where(
        and(
          eq(notificationDeliveries.organizationId, input.organizationId),
          eq(notificationDeliveries.idempotencyKey, input.idempotencyKey)
        )
      )
      .limit(1);
    return { delivery: refetched[0]!, created: false };
  }

  return { delivery: inserted[0], created: true };
}

export async function claimDueNotificationDeliveries(
  db: Database,
  options: {
    batchSize: number;
    leaseDurationMs: number;
    leaseToken: string;
    now?: Date;
  }
): Promise<NotificationDeliveryRecord[]> {
  const now = options.now ?? new Date();
  const leaseExpiresAt = new Date(now.getTime() + options.leaseDurationMs);

  return db.transaction(async (tx) => {
    const claimed = await tx.execute<NotificationDeliveryRecord>(sql`
      WITH due AS (
        SELECT id
        FROM notification_deliveries
        WHERE (
          (status = 'pending' AND scheduled_at <= ${now})
          OR (status = 'retry_scheduled' AND (next_retry_at IS NULL OR next_retry_at <= ${now}))
          OR (status = 'processing' AND lease_expires_at IS NOT NULL AND lease_expires_at < ${now})
        )
        ORDER BY scheduled_at ASC, id ASC
        LIMIT ${options.batchSize}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE notification_deliveries d
      SET
        status = 'processing',
        lease_token = ${options.leaseToken},
        lease_expires_at = ${leaseExpiresAt},
        attempt_count = d.attempt_count + 1,
        updated_at = ${now}
      FROM due
      WHERE d.id = due.id
      RETURNING
        d.id,
        d.organization_id AS "organizationId",
        d.notification_id AS "notificationId",
        d.recipient_user_id AS "recipientUserId",
        d.contact_id AS "contactId",
        d.channel,
        d.purpose,
        d.template_key AS "templateKey",
        d.template_version AS "templateVersion",
        d.status,
        d.attempt_count AS "attemptCount",
        d.idempotency_key AS "idempotencyKey",
        d.provider,
        d.provider_message_id AS "providerMessageId",
        d.suppression_reason AS "suppressionReason",
        d.scheduled_at AS "scheduledAt",
        d.next_retry_at AS "nextRetryAt",
        d.lease_token AS "leaseToken",
        d.lease_expires_at AS "leaseExpiresAt",
        d.sent_at AS "sentAt",
        d.delivered_at AS "deliveredAt",
        d.safe_error_code AS "safeErrorCode",
        d.metadata,
        d.created_at AS "createdAt",
        d.updated_at AS "updatedAt"
    `);

    return Array.from(claimed);
  });
}

export async function markDeliveryAccepted(
  executor: DbExecutor,
  deliveryId: string,
  leaseToken: string,
  providerName: string,
  providerMessageId: string | null
): Promise<boolean> {
  const now = new Date();
  const updated = await executor
    .update(notificationDeliveries)
    .set({
      status: "provider_accepted",
      provider: providerName,
      providerMessageId,
      sentAt: now,
      leaseToken: null,
      leaseExpiresAt: null,
      safeErrorCode: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(notificationDeliveries.id, deliveryId),
        eq(notificationDeliveries.leaseToken, leaseToken),
        eq(notificationDeliveries.status, "processing")
      )
    )
    .returning({ id: notificationDeliveries.id });
  return updated.length > 0;
}

export async function markDeliverySuppressed(
  executor: DbExecutor,
  deliveryId: string,
  leaseToken: string,
  suppressionReason: string
): Promise<boolean> {
  const now = new Date();
  const updated = await executor
    .update(notificationDeliveries)
    .set({
      status: "suppressed",
      suppressionReason,
      leaseToken: null,
      leaseExpiresAt: null,
      safeErrorCode: suppressionReason.toUpperCase(),
      updatedAt: now,
    })
    .where(
      and(
        eq(notificationDeliveries.id, deliveryId),
        eq(notificationDeliveries.leaseToken, leaseToken),
        eq(notificationDeliveries.status, "processing")
      )
    )
    .returning({ id: notificationDeliveries.id });
  return updated.length > 0;
}

export async function scheduleDeliveryRetry(
  executor: DbExecutor,
  deliveryId: string,
  leaseToken: string,
  nextRetryAt: Date,
  safeErrorCode: string
): Promise<boolean> {
  const now = new Date();
  const updated = await executor
    .update(notificationDeliveries)
    .set({
      status: "retry_scheduled",
      nextRetryAt,
      leaseToken: null,
      leaseExpiresAt: null,
      safeErrorCode,
      updatedAt: now,
    })
    .where(
      and(
        eq(notificationDeliveries.id, deliveryId),
        eq(notificationDeliveries.leaseToken, leaseToken),
        eq(notificationDeliveries.status, "processing")
      )
    )
    .returning({ id: notificationDeliveries.id });
  return updated.length > 0;
}

export async function markDeliveryFailed(
  executor: DbExecutor,
  deliveryId: string,
  leaseToken: string,
  safeErrorCode: string
): Promise<boolean> {
  const now = new Date();
  const updated = await executor
    .update(notificationDeliveries)
    .set({
      status: "failed",
      leaseToken: null,
      leaseExpiresAt: null,
      safeErrorCode,
      updatedAt: now,
    })
    .where(
      and(
        eq(notificationDeliveries.id, deliveryId),
        eq(notificationDeliveries.leaseToken, leaseToken),
        eq(notificationDeliveries.status, "processing")
      )
    )
    .returning({ id: notificationDeliveries.id });
  return updated.length > 0;
}

export async function markDeliveryUnknown(
  executor: DbExecutor,
  deliveryId: string,
  leaseToken: string,
  providerName: string,
  safeErrorCode: string
): Promise<boolean> {
  const now = new Date();
  const updated = await executor
    .update(notificationDeliveries)
    .set({
      status: "delivery_unknown",
      provider: providerName,
      leaseToken: null,
      leaseExpiresAt: null,
      safeErrorCode,
      updatedAt: now,
    })
    .where(
      and(
        eq(notificationDeliveries.id, deliveryId),
        eq(notificationDeliveries.leaseToken, leaseToken),
        eq(notificationDeliveries.status, "processing")
      )
    )
    .returning({ id: notificationDeliveries.id });
  return updated.length > 0;
}

