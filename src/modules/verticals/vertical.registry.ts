import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";
import { MFD_VERTICAL_DEFINITION } from "./definitions/mfd";
import type { VerticalDefinition, VerticalIdentifier } from "./vertical.types";

function createDisabledVertical(
  id: VerticalIdentifier,
  displayName: string,
  description: string
): VerticalDefinition {
  return {
    id,
    displayName,
    description,
    enabled: false,
    supportedProfileFields: [],
    requiredOnboardingFields: [],
    supportedCredentialCategories: [],
    contentCategories: [],
    disclosureConfigurationRefs: [],
    workflowCapabilities: [],
  };
}

const VERTICAL_REGISTRY: Readonly<
  Record<VerticalIdentifier, VerticalDefinition>
> = {
  mfd: MFD_VERTICAL_DEFINITION,
  insurance: createDisabledVertical(
    "insurance",
    "Insurance Advisor",
    "Future vertical extension for insurance advisors (disabled in V1)."
  ),
  wealth: createDisabledVertical(
    "wealth",
    "Wealth Advisor",
    "Future vertical extension for wealth advisors (disabled in V1)."
  ),
  financial_planning: createDisabledVertical(
    "financial_planning",
    "Financial Planner",
    "Future vertical extension for financial planners (disabled in V1)."
  ),
  ca: createDisabledVertical(
    "ca",
    "Chartered Accountant",
    "Future vertical extension for chartered accountants (disabled in V1)."
  ),
  loan_dsa: createDisabledVertical(
    "loan_dsa",
    "Loan Consultant / DSA",
    "Future vertical extension for loan consultants and DSAs (disabled in V1)."
  ),
};

export function listVerticalDefinitions(options?: {
  enabledOnly?: boolean;
}): VerticalDefinition[] {
  const all = Object.values(VERTICAL_REGISTRY);
  if (options?.enabledOnly) {
    return all.filter((v) => v.enabled);
  }
  return all;
}

export function getVerticalDefinition(
  vertical: VerticalIdentifier
): VerticalDefinition {
  const def = VERTICAL_REGISTRY[vertical];
  if (!def) {
    throw new UnprocessableEntityError(`Unsupported vertical "${vertical}"`);
  }
  return def;
}

export function assertEnabledVertical(
  vertical: VerticalIdentifier
): VerticalDefinition {
  const def = getVerticalDefinition(vertical);
  if (!def.enabled) {
    throw new UnprocessableEntityError(
      `Vertical "${vertical}" is not enabled in this phase`
    );
  }
  return def;
}

