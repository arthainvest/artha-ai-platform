import type { VerticalDefinition } from "../vertical.types";

export const MFD_VERTICAL_DEFINITION: VerticalDefinition = {
  id: "mfd",
  displayName: "Mutual Fund Distributor (MFD)",
  description:
    "Digital branding, trust, educational content, and growth workflows for Mutual Fund Distributors.",
  enabled: true,
  supportedProfileFields: [
    "displayName",
    "businessName",
    "professionalTitle",
    "biography",
    "yearsOfExperience",
    "location",
    "serviceAreas",
    "services",
    "targetCustomers",
    "specializations",
    "valueProposition",
    "educationalContentFocus",
    "businessEmail",
    "businessPhone",
    "whatsappBusinessNumber",
    "websiteUrl",
    "socialLinks",
  ],
  requiredOnboardingFields: [
    "displayName",
    "businessName",
    "professionalTitle",
    "biography",
    "location",
    "services",
    "targetCustomers",
    "businessEmail",
    "primaryLanguage",
    "communicationTone",
  ],
  supportedCredentialCategories: ["amfi_arn", "euin", "nism_va"],
  contentCategories: [
    "sip_discipline",
    "goal_based_investing",
    "investor_education",
    "asset_allocation_basics",
    "market_perspective",
  ],
  disclosureConfigurationRefs: [
    "mfd_standard_risk_disclosure",
    "mfd_arn_euin_display_notice",
  ],
  workflowCapabilities: [
    "brand_passport_onboarding",
    "trust_page_profile",
    "ai_brand_twin_drafts",
    "lead_capture_and_follow_up",
  ],
};

