import type { OnboardingStatus } from "@/modules/professionals/professional.schemas";
import { getVerticalDefinition } from "@/modules/verticals/vertical.registry";
import type { VerticalIdentifier } from "@/modules/verticals/vertical.types";
import type {
  BrandProfileData,
  CommunicationPreferences,
} from "./brand-passport.schemas";

export interface OnboardingProgressSummary {
  vertical: VerticalIdentifier;
  derivedStatus: OnboardingStatus;
  requiredFields: readonly string[];
  completedRequiredFields: string[];
  missingRequiredFields: string[];
  readiness: {
    brandingFieldsComplete: boolean;
    credentialVerificationPending: true;
    websitePublished: false;
    complianceCertified: false;
  };
}

function hasValue(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === "string") return val.trim().length > 0;
  if (Array.isArray(val)) return val.length > 0;
  return true;
}

/**
 * Derives onboarding completion strictly from vertical-required fields.
 * Never implies credential verification, published Trust Page, or legal compliance.
 */
export function evaluateBrandOnboarding(
  vertical: VerticalIdentifier,
  profileData: BrandProfileData,
  communicationPreferences: CommunicationPreferences,
  hasApprovedVersion: boolean
): OnboardingProgressSummary {
  const def = getVerticalDefinition(vertical);
  const combined: Record<string, unknown> = {
    ...profileData,
    ...communicationPreferences,
  };

  const completedRequiredFields: string[] = [];
  const missingRequiredFields: string[] = [];

  for (const field of def.requiredOnboardingFields) {
    if (hasValue(combined[field])) {
      completedRequiredFields.push(field);
    } else {
      missingRequiredFields.push(field);
    }
  }

  let derivedStatus: OnboardingStatus = "not_started";
  if (hasApprovedVersion) {
    derivedStatus = "completed";
  } else if (missingRequiredFields.length === 0) {
    derivedStatus = "ready_for_review";
  } else if (completedRequiredFields.length > 0) {
    derivedStatus = "in_progress";
  }

  return {
    vertical,
    derivedStatus,
    requiredFields: def.requiredOnboardingFields,
    completedRequiredFields,
    missingRequiredFields,
    readiness: {
      brandingFieldsComplete: missingRequiredFields.length === 0,
      credentialVerificationPending: true,
      websitePublished: false,
      complianceCertified: false,
    },
  };
}

