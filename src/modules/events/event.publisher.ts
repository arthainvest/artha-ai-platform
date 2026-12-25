import { randomUUID } from "node:crypto";
import { getEnv } from "@/config/env";
import type { DbExecutor } from "@/modules/audit/audit.service";
import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";
import { insertDomainEvent, type DomainEventRecord } from "./event.repository";
import {
  type PublishDomainEventInput,
  validateAndSanitizeEventInput,
} from "./event.schemas";

/**
 * Persists a validated domain event into the transactional outbox.
 * Must be called with the same transaction executor as the mutating business operation.
 */
export async function publishDomainEvent(
  executor: DbExecutor,
  rawInput: PublishDomainEventInput
): Promise<DomainEventRecord> {
  const validated = validateAndSanitizeEventInput(rawInput);
  const maxDepth = getEnv().AUTOMATION_MAX_CHAIN_DEPTH;

  if (validated.chainDepth > maxDepth) {
    throw new UnprocessableEntityError(
      `Automation event chain depth (${validated.chainDepth}) exceeds limit (${maxDepth})`
    );
  }

  const now = new Date();
  return insertDomainEvent(executor, {
    organizationId: validated.organizationId,
    eventType: validated.eventType,
    schemaVersion: validated.schemaVersion,
    aggregateType: validated.aggregateType,
    aggregateId: validated.aggregateId,
    payload: validated.payload,
    actorType: validated.actorType,
    actorUserId: validated.actorUserId ?? null,
    correlationId: validated.correlationId ?? randomUUID(),
    causationId: validated.causationId ?? null,
    origin: validated.origin,
    chainDepth: validated.chainDepth,
    status: "pending",
    attemptCount: 0,
    availableAt: now,
    createdAt: now,
    updatedAt: now,
  });
}

