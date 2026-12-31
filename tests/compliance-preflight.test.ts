import { describe, expect, it } from "vitest";
import { hasPermission } from "@/modules/authorization/roles";
import type { ResolvedPolicyPack } from "@/modules/compliance/policy.registry";
import {
  evaluateComplianceRules,
  normalizeTextForCompliance,
} from "@/modules/compliance/rule-engine";
import type { DisclosureVersionRecord } from "@/modules/disclosures/disclosure.service";
import type { TrustedProfessionalContext } from "@/modules/trust/trusted-context.service";

const now = new Date();

function buildTrustedContext(
  overrides: Partial<TrustedProfessionalContext> = {}
): TrustedProfessionalContext {
  return {
    schemaVersion: 1,
    effectiveAt: now,
    contextFingerprint: "fp-1",
    brandContext: {
      organizationId: "org-1",
      professionalId: "prof-1",
      brandPassportId: "bp-1",
      brandPassportVersionId: "bpv-1",
      versionNumber: 1,
      schemaVersion: 1,
      approvedAt: now,
      contentHash: "hash-bp",
      brand: {
        professionalId: "prof-1",
        vertical: "mfd",
        displayName: "Asha Mehta",
        businessName: "Mehta FinServe",
        professionalTitle: "MFD",
        biography: null,
        yearsOfExperience: 8,
        location: "Mumbai",
        serviceAreas: ["Mumbai"],
        services: ["SIP Education"],
        targetCustomers: ["Families"],
        specializations: ["Mutual Funds"],
        valueProposition: "Disciplined investing",
        publicContact: {
          businessEmail: null,
          businessPhone: null,
          whatsappBusinessNumber: null,
          websiteUrl: null,
          socialLinks: null,
        },
        brandPreferences: {},
        communicationPreferences: {
          primaryLanguage: "en",
          additionalLanguages: [],
          communicationTone: "educational",
          approvedCtas: [],
        },
      },
    },
    credentials: [
      {
        credentialId: "cred-1",
        versionId: "cv-1",
        credentialType: "amfi_arn",
        credentialIdentifier: "ARN-123456",
        issuingAuthority: "AMFI",
        title: "AMFI Registered MFD",
        verificationStatus: "internally_approved",
        issuedAt: now,
        expiresAt: null,
        publicVisibility: true,
      },
    ],
    disclosures: [],
    facts: [
      {
        factId: "fact-1",
        versionId: "fv-1",
        factType: "practice_focus",
        isSensitiveClaim: false,
        displayValue: "Educating families on SIP discipline since 2018.",
        publicVisibility: true,
      },
    ],
    assets: [],
    testimonials: [],
    provenance: {
      brandPassportVersionId: "bpv-1",
      credentialVersionIds: ["cv-1"],
      disclosureVersionIds: ["dv-1"],
      factVersionIds: ["fv-1"],
      assetIds: [],
      testimonialIds: [],
    },
    ...overrides,
  };
}

const sampleDisclosure: DisclosureVersionRecord = {
  id: "dv-1",
  organizationId: "org-1",
  disclosureId: "disc-1",
  versionNumber: 1,
  revision: 1,
  status: "approved",
  title: "Standard MF Risk Disclosure",
  disclosureText:
    "Mutual Fund investments are subject to market risks, read all scheme related documents carefully.",
  language: "en",
  applicableVertical: "mfd",
  contentCategory: null,
  applicableChannel: null,
  effectiveFrom: now,
  effectiveTo: null,
  contentHash: "hash-disc",
  createdBy: "u-1",
  submittedBy: "u-1",
  submittedAt: now,
  reviewedBy: "u-2",
  reviewedAt: now,
  reviewReason: null,
  createdAt: now,
  updatedAt: now,
};

const basePolicyPack: ResolvedPolicyPack = {
  policyVersionIds: ["platform:2026.1-conservative-mfd"],
  baselinePackVersion: "2026.1-conservative-mfd",
  provenance: {
    sourceType: "internal_platform_safety_default",
    regulatoryValidationStatus: "pending_client_legal_validation",
  },
  extraBlockedPhrases: [],
  extraWarningPhrases: [],
  requireDisclosure: true,
};

describe("R5 Compliance Preflight Rule Engine & RBAC", () => {
  it("classifies valid educational content with approved disclosure as GREEN", () => {
    const res = evaluateComplianceRules({
      title: "Understanding SIP Discipline",
      bodyText:
        "Mutual funds do not offer guaranteed returns. Systematic Investment Plans help investors build disciplined habits under ARN-123456.",
      callToAction: "Learn more about goal-based investing.",
      disclosuresApplied: [
        {
          versionId: "dv-1",
          disclosureText: sampleDisclosure.disclosureText,
        },
      ],
      applicableDisclosures: [sampleDisclosure],
      trustedContext: buildTrustedContext(),
      policyPack: basePolicyPack,
      provenance: { credentialVersionIds: ["cv-1"] },
    });

    expect(res.classification).toBe("green");
    expect(res.findings).toHaveLength(0);
  });

  it("classifies borderline superlatives and links as AMBER (acknowledgeable)", () => {
    const res = evaluateComplianceRules({
      title: "Building Long-Term Wealth",
      bodyText:
        "Learn how top performing funds are evaluated in educational guides at https://example.com/guide.",
      callToAction: null,
      disclosuresApplied: [
        {
          versionId: "dv-1",
          disclosureText: sampleDisclosure.disclosureText,
        },
      ],
      applicableDisclosures: [sampleDisclosure],
      trustedContext: buildTrustedContext(),
      policyPack: basePolicyPack,
      provenance: { credentialVersionIds: ["cv-1"] },
    });

    expect(res.classification).toBe("amber");
    expect(res.findings.every((f) => f.severity === "warning" && f.acknowledgementEligible)).toBe(
      true
    );
  });

  it("blocks guaranteed returns, zero-width evasion, fabricated ARN, unsupported CAGR/AUM, and missing disclosure as RED", () => {
    const normalized = normalizeTextForCompliance("gu\u200Baranteed\uFEFF   returns");
    expect(normalized).toBe("guaranteed returns");

    const res = evaluateComplianceRules({
      title: "Get gu\u200Baranteed returns of 18% p.a.",
      bodyText:
        "Invest with ARN-999999 managing ₹500 Crore AUM for 100% safe wealth creation.",
      callToAction: null,
      disclosuresApplied: [],
      applicableDisclosures: [sampleDisclosure],
      trustedContext: buildTrustedContext(),
      policyPack: basePolicyPack,
      provenance: { credentialVersionIds: ["cv-revoked"] },
    });

    expect(res.classification).toBe("red");
    const categories = res.findings.map((f) => f.category);
    expect(categories).toEqual(
      expect.arrayContaining([
        "guaranteed_returns",
        "risk_free_claim",
        "unsupported_claim",
        "unverified_credential",
        "missing_disclosure",
      ])
    );
    expect(res.findings.some((f) => f.acknowledgementEligible)).toBe(false);
  });

  it("enforces organization tightening phrases without weakening baseline", () => {
    const res = evaluateComplianceRules({
      title: "SIP Overview",
      bodyText: "This is a secret bonus scheme.",
      callToAction: null,
      disclosuresApplied: [
        {
          versionId: "dv-1",
          disclosureText: sampleDisclosure.disclosureText,
        },
      ],
      applicableDisclosures: [sampleDisclosure],
      trustedContext: buildTrustedContext(),
      policyPack: {
        ...basePolicyPack,
        extraBlockedPhrases: ["secret bonus scheme"],
      },
      provenance: {},
    });

    expect(res.classification).toBe("red");
    expect(res.findings[0]?.ruleId).toBe("ORG-BLOCK");
  });

  it("enforces R5 RBAC permission separation", () => {
    expect(hasPermission("owner", "compliance:approve")).toBe(true);
    expect(hasPermission("admin", "compliance:approve")).toBe(true);
    expect(hasPermission("manager", "content:authorize_publication")).toBe(true);
    expect(hasPermission("agent", "compliance:submit_review")).toBe(true);
    expect(hasPermission("agent", "compliance:approve")).toBe(false);
    expect(hasPermission("agent", "content:authorize_publication")).toBe(false);
    expect(hasPermission("viewer", "compliance:evaluate")).toBe(false);
  });
});

