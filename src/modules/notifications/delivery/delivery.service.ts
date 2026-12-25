import { getEnv } from "@/config/env";
import type { Database } from "@/db";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { evaluateCommunicationPolicy } from "@/modules/communications/communication.policy";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { getEmailProvider } from "../providers/provider.registry";
import {
  markDeliveryAccepted,
  markDeliveryFailed,
  markDeliverySuppressed,
  markDeliveryUnknown,
  scheduleDeliveryRetry,
  type NotificationDeliveryRecord,
} from "./delivery.repository";
import {
  computeDeliveryRetryDelayMs,
  isRetryableDeliveryCategory,
} from "./delivery.retry";
import {
  isApprovedTemplateKey,
  renderNotificationTemplate,
} from "./delivery.templates";

export type DeliveryOutcome =
  | "provider_accepted"
  | "suppressed"
  | "retry_scheduled"
  | "failed"
  | "delivery_unknown";

/**
 * Processes a claimed delivery job.
 * Re-evaluates communication policy and consent immediately prior to external
 * submission, renders an approved template, and never retries ambiguous sends.
 */
export async function processClaimedNotificationDelivery(
  db: Database,
  delivery: NotificationDeliveryRecord,
  leaseToken: string
): Promise<DeliveryOutcome> {
  const env = getEnv();
  const templateEligible = isApprovedTemplateKey(delivery.templateKey);

  const policy = await evaluateCommunicationPolicy(db, {
    organizationId: delivery.organizationId,
    channel: delivery.channel,
    purpose: delivery.purpose,
    recipientUserId: delivery.recipientUserId,
    contactId: delivery.contactId,
    templateEligible,
  });

  if (!policy.allowed || !policy.destination) {
    const reason = policy.suppressionReason ?? "policy_denied";
    const suppressed = await markDeliverySuppressed(
      db,
      delivery.id,
      leaseToken,
      reason
    );
    if (suppressed) {
      await recordAuditLog(db, {
        organizationId: delivery.organizationId,
        actorUserId: null,
        action: "notification_delivery_suppressed",
        resourceType: "notification_delivery",
        resourceId: delivery.id,
        metadata: {
          channel: delivery.channel,
          purpose: delivery.purpose,
          suppressionReason: reason,
        },
      });
    }
    return "suppressed";
  }

  let rendered;
  try {
    rendered = renderNotificationTemplate(
      delivery.templateKey,
      delivery.metadata
    );
  } catch {
    await markDeliveryFailed(
      db,
      delivery.id,
      leaseToken,
      "INVALID_TEMPLATE_OR_PARAMS"
    );
    return "failed";
  }

  const provider = getEmailProvider();
  const configCheck = provider.validateConfiguration();
  if (!configCheck.valid) {
    const reason =
      provider.name === "disabled"
        ? "provider_disabled"
        : "PROVIDER_NOT_CONFIGURED";
    if (provider.name === "disabled") {
      await markDeliverySuppressed(db, delivery.id, leaseToken, reason);
      return "suppressed";
    }
    await markDeliveryFailed(db, delivery.id, leaseToken, reason);
    await recordDeliveryFailure(db, delivery, reason);
    return "failed";
  }

  try {
    const response = await provider.send({
      to: policy.destination,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      idempotencyKey: delivery.idempotencyKey,
    });

    await markDeliveryAccepted(
      db,
      delivery.id,
      leaseToken,
      response.providerName,
      response.providerMessageId
    );
    return "provider_accepted";
  } catch (error) {
    const classified = provider.classifyError(error);

    if (classified.category === "ambiguous_outcome") {
      await markDeliveryUnknown(
        db,
        delivery.id,
        leaseToken,
        provider.name,
        classified.safeCode
      );
      await recordDeliveryFailure(db, delivery, classified.safeCode);
      return "delivery_unknown";
    }

    if (
      isRetryableDeliveryCategory(classified.category) &&
      delivery.attemptCount < env.NOTIFICATION_MAX_ATTEMPTS
    ) {
      const delayMs = computeDeliveryRetryDelayMs(
        delivery.attemptCount,
        env.NOTIFICATION_RETRY_BASE_MS,
        env.NOTIFICATION_RETRY_MAX_MS,
        classified.retryAfterMs
      );
      await scheduleDeliveryRetry(
        db,
        delivery.id,
        leaseToken,
        new Date(Date.now() + delayMs),
        classified.safeCode
      );
      return "retry_scheduled";
    }

    await markDeliveryFailed(db, delivery.id, leaseToken, classified.safeCode);
    await recordDeliveryFailure(db, delivery, classified.safeCode);
    return "failed";
  }
}

async function recordDeliveryFailure(
  db: Database,
  delivery: NotificationDeliveryRecord,
  safeErrorCode: string
): Promise<void> {
  await db.transaction(async (tx) => {
    await recordAuditLog(tx, {
      organizationId: delivery.organizationId,
      actorUserId: null,
      action: "notification_delivery_failed",
      resourceType: "notification_delivery",
      resourceId: delivery.id,
      metadata: {
        channel: delivery.channel,
        safeErrorCode,
        attemptCount: delivery.attemptCount,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: delivery.organizationId,
      eventType: "notification.delivery_failed",
      aggregateType: "notification_delivery",
      aggregateId: delivery.id,
      payload: {
        deliveryId: delivery.id,
        notificationId: delivery.notificationId,
        channel: delivery.channel,
        safeErrorCode,
      },
      actorType: "system",
      actorUserId: null,
      origin: "scheduler",
      chainDepth: 0,
    });
  });
}

