import type { conversationStatusEnum } from "@/db/schema/enums";
import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";
import type { AuditAction } from "@/modules/audit/audit.service";

export type ConversationStatus =
  (typeof conversationStatusEnum.enumValues)[number];

export const ALLOWED_CONVERSATION_TRANSITIONS: Readonly<
  Record<ConversationStatus, readonly ConversationStatus[]>
> = {
  open: ["waiting_customer", "waiting_advisor", "resolved", "closed"],
  waiting_customer: ["open", "waiting_advisor", "resolved", "closed"],
  waiting_advisor: ["open", "waiting_customer", "resolved", "closed"],
  resolved: ["open", "closed"],
  closed: ["open"],
};

export interface ConversationTransitionDecision {
  fromStatus: ConversationStatus;
  toStatus: ConversationStatus;
  closedAt?: Date | null;
  auditAction: AuditAction;
}

export function evaluateConversationTransition(
  fromStatus: ConversationStatus,
  toStatus: ConversationStatus
): ConversationTransitionDecision {
  if (fromStatus === toStatus) {
    throw new UnprocessableEntityError(
      `Conversation is already in "${toStatus}" status`
    );
  }

  const allowed = ALLOWED_CONVERSATION_TRANSITIONS[fromStatus];
  if (!allowed.includes(toStatus)) {
    throw new UnprocessableEntityError(
      `Invalid conversation status transition from "${fromStatus}" to "${toStatus}"`
    );
  }

  if (toStatus === "closed") {
    return {
      fromStatus,
      toStatus,
      closedAt: new Date(),
      auditAction: "conversation_closed",
    };
  }

  if (fromStatus === "closed" && toStatus === "open") {
    return {
      fromStatus,
      toStatus,
      closedAt: null,
      auditAction: "conversation_reopened",
    };
  }

  return {
    fromStatus,
    toStatus,
    auditAction: "conversation_updated",
  };
}

