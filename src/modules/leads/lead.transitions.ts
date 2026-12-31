import type { leadStatusEnum } from "@/db/schema/enums";
import {
  ConflictError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";

export type LeadStatus = (typeof leadStatusEnum.enumValues)[number];

export const ALLOWED_LEAD_TRANSITIONS: Readonly<
  Record<LeadStatus, readonly LeadStatus[]>
> = {
  new: ["contacted", "qualified", "appointment_scheduled", "follow_up", "lost", "archived"],
  contacted: ["qualified", "appointment_scheduled", "follow_up", "lost", "archived"],
  qualified: ["appointment_scheduled", "follow_up", "converted", "lost", "archived"],
  appointment_scheduled: ["qualified", "follow_up", "converted", "lost", "archived"],
  follow_up: ["contacted", "qualified", "appointment_scheduled", "converted", "lost", "archived"],
  converted: ["archived"],
  lost: ["contacted", "qualified", "follow_up", "archived"],
  archived: ["contacted", "follow_up"],
};

export interface TransitionDecision {
  fromStatus: LeadStatus;
  toStatus: LeadStatus;
  activityType:
    | "status_changed"
    | "lead_converted"
    | "lead_lost"
    | "lead_reopened";
  convertedAt?: Date;
  lostReason?: string;
}

/**
 * Validates a lead status transition against the centralized policy.
 */
export function evaluateLeadTransition(
  fromStatus: LeadStatus,
  toStatus: LeadStatus,
  lostReason?: string | null
): TransitionDecision {
  if (fromStatus === toStatus) {
    if (toStatus === "converted") {
      throw new ConflictError("Lead has already been converted");
    }
    throw new UnprocessableEntityError(`Lead is already in "${toStatus}" status`);
  }

  const allowed = ALLOWED_LEAD_TRANSITIONS[fromStatus];
  if (!allowed.includes(toStatus)) {
    throw new UnprocessableEntityError(
      `Invalid lead status transition from "${fromStatus}" to "${toStatus}"`
    );
  }

  if (toStatus === "lost") {
    const trimmedReason = lostReason?.trim() ?? "";
    if (trimmedReason.length < 3) {
      throw new ValidationError(
        "A meaningful lostReason (at least 3 characters) is required when marking a lead as lost"
      );
    }
    return {
      fromStatus,
      toStatus,
      activityType: "lead_lost",
      lostReason: trimmedReason,
    };
  }

  if (toStatus === "converted") {
    return {
      fromStatus,
      toStatus,
      activityType: "lead_converted",
      convertedAt: new Date(),
    };
  }

  if (fromStatus === "lost") {
    return {
      fromStatus,
      toStatus,
      activityType: "lead_reopened",
    };
  }

  return {
    fromStatus,
    toStatus,
    activityType: "status_changed",
  };
}

