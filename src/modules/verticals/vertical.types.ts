import type { verticalTypeEnum } from "@/db/schema/enums";

export type VerticalIdentifier = (typeof verticalTypeEnum.enumValues)[number];

export interface VerticalDefinition {
  id: VerticalIdentifier;
  displayName: string;
  description: string;
  enabled: boolean;
  supportedProfileFields: readonly string[];
  requiredOnboardingFields: readonly string[];
  supportedCredentialCategories: readonly string[];
  contentCategories: readonly string[];
  disclosureConfigurationRefs: readonly string[];
  workflowCapabilities: readonly string[];
}

