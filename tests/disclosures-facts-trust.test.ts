import { describe, expect, it } from "vitest";
import { toSafeBrandAssetDto } from "@/modules/brand-assets/brand-asset.service";
import {
  createBrandFactSchema,
  PROHIBITED_CLAIM_PATTERN,
  SENSITIVE_FACT_TYPES,
} from "@/modules/brand-facts/brand-fact.schemas";
import { toPublicTrustProjection } from "@/modules/trust/trusted-context.service";

describe("R2 Brand Facts, Assets & Public Trust Projection", () => {
  it("blocks guaranteed-return and unsupported performance claims", () => {
    expect(
      PROHIBITED_CLAIM_PATTERN.test(
        "Invest in our SIP for guaranteed returns every year"
      )
    ).toBe(true);
    expect(
      PROHIBITED_CLAIM_PATTERN.test("100% safe risk-free wealth plan")
    ).toBe(true);
    expect(
      PROHIBITED_CLAIM_PATTERN.test(
        "12 years serving salaried families in Pune"
      )
    ).toBe(false);

    expect(SENSITIVE_FACT_TYPES.has("aum_claim")).toBe(true);
    expect(SENSITIVE_FACT_TYPES.has("clients_served")).toBe(true);
    expect(
      createBrandFactSchema.safeParse({
        factType: "years_of_experience",
        displayValue: "10+ years in mutual fund distribution",
        source: "advisor_profile",
        publicVisibility: true,
      }).success
    ).toBe(true);
  });

  it("strips private storage keys from BrandAsset DTOs and private items from PublicTrustProjection", () => {
    const dto = toSafeBrandAssetDto({
      id: "asset-1",
      organizationId: "org-1",
      professionalId: "prof-1",
      assetType: "business_logo",
      storageProvider: "s3",
      storageKey: "org/org-1/secret-key/logo.png",
      originalFilename: "logo.png",
      mimeType: "image/png",
      fileSize: 1024,
      sha256Hash: "abc",
      widthPx: 200,
      heightPx: 200,
      altText: "Firm logo",
      status: "approved",
      publicEligible: true,
      reviewedBy: "rev-1",
      reviewedAt: new Date(),
      createdBy: "u-1",
      archivedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(JSON.stringify(dto)).not.toContain("secret-key");

    const proj = toPublicTrustProjection({
      schemaVersion: 1,
      effectiveAt: new Date(),
      contextFingerprint: "fp-1",
      brandContext: {
        organizationId: "org-1",
        professionalId: "prof-1",
        brandPassportId: "bp-1",
        brandPassportVersionId: "bpv-1",
        versionNumber: 1,
        schemaVersion: 1,
        approvedAt: new Date(),
        contentHash: "ch-1",
        brand: {
          professionalId: "prof-1",
          vertical: "mfd",
          displayName: "Asha",
          businessName: "Mehta Wealth",
          professionalTitle: "MFD",
          biography: null,
          yearsOfExperience: 10,
          location: "Mumbai",
          serviceAreas: [],
          services: [],
          targetCustomers: [],
          specializations: [],
          valueProposition: null,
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
          credentialId: "c1",
          versionId: "cv1",
          credentialType: "amfi_arn",
          credentialIdentifier: "ARN-001",
          issuingAuthority: "AMFI",
          title: "ARN",
          verificationStatus: "internally_approved",
          issuedAt: null,
          expiresAt: null,
          publicVisibility: true,
        },
        {
          credentialId: "c2",
          versionId: "cv2",
          credentialType: "euin",
          credentialIdentifier: "E-PRIVATE",
          issuingAuthority: "AMFI",
          title: "EUIN",
          verificationStatus: "internally_approved",
          issuedAt: null,
          expiresAt: null,
          publicVisibility: false,
        },
      ],
      disclosures: [],
      facts: [
        {
          factId: "f1",
          versionId: "fv1",
          factType: "service_area",
          isSensitiveClaim: false,
          displayValue: "Mumbai",
          publicVisibility: true,
        },
        {
          factId: "f2",
          versionId: "fv2",
          factType: "aum_claim",
          isSensitiveClaim: true,
          displayValue: "Internal only",
          publicVisibility: false,
        },
      ],
      assets: [],
      testimonials: [],
      provenance: {
        brandPassportVersionId: "bpv-1",
        credentialVersionIds: ["cv1", "cv2"],
        disclosureVersionIds: [],
        factVersionIds: ["fv1", "fv2"],
        assetIds: [],
        testimonialIds: [],
      },
    });

    expect(proj.credentials).toHaveLength(1);
    expect(proj.credentials[0]?.credentialIdentifier).toBe("ARN-001");
    expect(proj.facts).toHaveLength(1);
    expect(proj.facts[0]?.displayValue).toBe("Mumbai");
  });
});

