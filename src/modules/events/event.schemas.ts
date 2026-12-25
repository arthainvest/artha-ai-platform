import { z } from "zod";
import { sanitizeAuditMetadata } from "@/modules/audit/audit.service";
import { ValidationError } from "@/modules/authorization/authorization.errors";
import {
  IMPLEMENTED_EVENT_TYPES,
  RESERVED_B8_EVENT_TYPES,
  type DomainEventType,
} from "./event.types";

const ALL_EVENT_TYPES = [
  ...IMPLEMENTED_EVENT_TYPES,
  ...RESERVED_B8_EVENT_TYPES,
] as const;

const EVENT_TYPE_SET: ReadonlySet<string> = new Set(ALL_EVENT_TYPES);

export function isSupportedEventType(value: string): value is DomainEventType {
  return EVENT_TYPE_SET.has(value);
}

const basePayloadSchema = z
  .record(z.string(), z.unknown())
  .refine(
    (obj) => JSON.stringify(obj).length <= 16384,
    "Event payload exceeds 16 KB limit"
  );

export const publishDomainEventSchema = z
  .object({
    organizationId: z.string().uuid(),
    eventType: z.enum(ALL_EVENT_TYPES),
    schemaVersion: z.number().int().min(1).default(1),
    aggregateType: z.string().trim().min(1).max(64),
    aggregateId: z.string().trim().min(1).max(128),
    payload: basePayloadSchema.default({}),
    actorType: z
      .enum(["user", "system", "ai_agent", "automation"])
      .default("user"),
    actorUserId: z.string().uuid().nullish(),
    correlationId: z.string().trim().min(1).max(128).optional(),
    causationId: z.string().trim().min(1).max(128).nullish(),
    origin: z
      .enum(["api", "ai", "automation", "scheduler"])
      .default("api"),
    chainDepth: z.number().int().min(0).max(20).default(0),
  })
  .strict();

export type PublishDomainEventInput = z.input<typeof publishDomainEventSchema>;

/**
 * Validates and sanitizes an event payload before outbox persistence.
 */
export function validateAndSanitizeEventInput(raw: PublishDomainEventInput) {
  const parsed = publishDomainEventSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }
  return {
    ...parsed.data,
    payload: sanitizeAuditMetadata(parsed.data.payload),
  };
}

