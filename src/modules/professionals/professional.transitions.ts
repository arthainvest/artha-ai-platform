import type { professionalStatusEnum } from "@/db/schema/enums";
import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";

export type ProfessionalStatus =
  (typeof professionalStatusEnum.enumValues)[number];

export const ALLOWED_PROFESSIONAL_TRANSITIONS: Readonly<
  Record<ProfessionalStatus, readonly ProfessionalStatus[]>
> = {
  draft: ["active", "suspended", "archived"],
  active: ["suspended", "archived"],
  suspended: ["active", "archived"],
  archived: [],
};

export function canTransitionProfessionalStatus(
  from: ProfessionalStatus,
  to: ProfessionalStatus
): boolean {
  return ALLOWED_PROFESSIONAL_TRANSITIONS[from].includes(to);
}

export function assertValidProfessionalTransition(
  from: ProfessionalStatus,
  to: ProfessionalStatus
): void {
  if (from === to) {
    throw new UnprocessableEntityError(
      `Professional is already in "${from}" status`
    );
  }
  if (!canTransitionProfessionalStatus(from, to)) {
    throw new UnprocessableEntityError(
      `Invalid professional status transition from "${from}" to "${to}"`
    );
  }
}

