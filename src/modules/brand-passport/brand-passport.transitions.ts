import type { brandPassportVersionStatusEnum } from "@/db/schema/enums";
import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";

export type BrandPassportVersionStatus =
  (typeof brandPassportVersionStatusEnum.enumValues)[number];

export const ALLOWED_VERSION_TRANSITIONS: Readonly<
  Record<BrandPassportVersionStatus, readonly BrandPassportVersionStatus[]>
> = {
  draft: ["submitted"],
  submitted: ["approved", "rejected"],
  approved: ["superseded"],
  rejected: [],
  superseded: [],
};

export function canTransitionBrandVersion(
  from: BrandPassportVersionStatus,
  to: BrandPassportVersionStatus
): boolean {
  return ALLOWED_VERSION_TRANSITIONS[from].includes(to);
}

export function assertValidBrandVersionTransition(
  from: BrandPassportVersionStatus,
  to: BrandPassportVersionStatus
): void {
  if (from === to) {
    throw new UnprocessableEntityError(
      `Brand Passport version is already in "${from}" status`
    );
  }
  if (!canTransitionBrandVersion(from, to)) {
    throw new UnprocessableEntityError(
      `Invalid Brand Passport version transition from "${from}" to "${to}"`
    );
  }
}

