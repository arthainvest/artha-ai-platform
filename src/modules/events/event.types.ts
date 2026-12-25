export const IMPLEMENTED_EVENT_TYPES = [
  "contact.created",
  "contact.updated",
  "contact.archived",
  "lead.created",
  "lead.updated",
  "lead.status_changed",
  "lead.assigned",
  "lead.converted",
  "lead.lost",
  "conversation.created",
  "conversation.assigned",
  "conversation.closed",
  "conversation.reopened",
  "conversation.handoff_requested",
  "conversation.ai_paused",
  "conversation.ai_resumed",
  "message.received",
  "message.sent",
  "ai.intent_classified",
  "knowledge.document_approved",
  "knowledge.approval_revoked",
  "automation.manual_triggered",
] as const;

export const RESERVED_B8_EVENT_TYPES = [
  "notification.requested",
  "follow_up_task.due",
] as const;

export type ImplementedEventType = (typeof IMPLEMENTED_EVENT_TYPES)[number];
export type ReservedB8EventType = (typeof RESERVED_B8_EVENT_TYPES)[number];
export type DomainEventType = ImplementedEventType | ReservedB8EventType;

export type EventActorType = "user" | "system" | "ai_agent" | "automation";
export type EventOrigin = "api" | "ai" | "automation" | "scheduler";

export interface DomainEventEnvelope {
  eventId: string;
  organizationId: string;
  eventType: DomainEventType;
  schemaVersion: number;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  actorType: EventActorType;
  actorUserId: string | null;
  correlationId: string;
  causationId: string | null;
  origin: EventOrigin;
  chainDepth: number;
  occurredAt: Date;
}

