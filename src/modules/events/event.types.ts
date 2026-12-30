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
  "follow_up_task.created",
  "follow_up_task.assigned",
  "follow_up_task.rescheduled",
  "follow_up_task.completed",
  "follow_up_task.cancelled",
  "follow_up_task.due",
  "notification.requested",
  "notification.created",
  "notification.delivery_failed",
  "consent.granted",
  "consent.withdrawn",
  "professional.created",
  "professional.updated",
  "professional.suspended",
  "professional.archived",
  "brand_passport.created",
  "brand_passport.updated",
  "brand_passport.submitted",
  "brand_passport.approved",
  "brand_passport.rejected",
  "credential.created",
  "credential.submitted",
  "credential.approved",
  "credential.rejected",
  "credential.expired",
  "credential.revoked",
  "disclosure.approved",
  "disclosure.superseded",
  "disclosure.withdrawn",
  "brand_fact.approved",
  "brand_fact.withdrawn",
  "testimonial.approved",
  "testimonial.withdrawn",
  "brand_asset.created",
  "brand_asset.approved",
  "brand_asset.revoked",
  "professional.trust_context_changed",
  "trust_page.created",
  "trust_page.updated",
  "trust_page.published",
  "trust_page.unpublished",
  "trust_page.archived",
  "trust_page.slug_changed",
  "trust_page.dependencies_invalidated",
  "content.created",
  "content.updated",
  "content.generation_requested",
  "content.generated",
  "content.generation_failed",
  "content.generation_blocked",
  "content.regenerated",
  "content.ready_for_review",
  "content.dependencies_invalidated",
  "content.archived",
  "content_template.created",
] as const;

export const RESERVED_B8_EVENT_TYPES = [] as const;

/**
 * Subset of events eligible for user-configured automation triggers.
 * Notification and consent events are excluded to prevent recursive loops
 * and unauthorized communication side effects.
 */
export const AUTOMATION_TRIGGER_ELIGIBLE_EVENTS = [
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
  "follow_up_task.created",
  "follow_up_task.assigned",
  "follow_up_task.rescheduled",
  "follow_up_task.completed",
  "follow_up_task.cancelled",
  "professional.created",
  "professional.updated",
  "professional.suspended",
  "professional.archived",
  "brand_passport.created",
  "brand_passport.updated",
  "brand_passport.submitted",
  "brand_passport.approved",
  "brand_passport.rejected",
  "credential.created",
  "credential.submitted",
  "credential.approved",
  "credential.rejected",
  "credential.expired",
  "credential.revoked",
  "disclosure.approved",
  "disclosure.superseded",
  "disclosure.withdrawn",
  "brand_fact.approved",
  "brand_fact.withdrawn",
  "testimonial.approved",
  "testimonial.withdrawn",
  "brand_asset.created",
  "brand_asset.approved",
  "brand_asset.revoked",
  "professional.trust_context_changed",
  "trust_page.created",
  "trust_page.updated",
  "trust_page.published",
  "trust_page.unpublished",
  "trust_page.archived",
  "trust_page.slug_changed",
  "trust_page.dependencies_invalidated",
  "content.created",
  "content.updated",
  "content.generation_requested",
  "content.generated",
  "content.generation_failed",
  "content.generation_blocked",
  "content.regenerated",
  "content.ready_for_review",
  "content.dependencies_invalidated",
  "content.archived",
  "content_template.created",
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

