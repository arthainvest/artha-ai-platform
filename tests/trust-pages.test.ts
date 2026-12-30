 import { describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { hasPermission } from "@/modules/authorization/roles";
import {
  buildDigitalBusinessCard,
  buildVCardDocument,
  escapeVCardValue,
} from "@/modules/trust-pages/public-profile.service";
import {
  buildWhatsAppClickToChatUrl,
  normalizeAndValidateSlug,
  websiteDraftConfigSchema,
} from "@/modules/trust-pages/trust-page.schemas";
import { buildTrustPageSnapshot } from "@/modules/trust-pages/trust-page.service";
import { POST as publishTrustPageRoute } from "@/app/api/organizations/[organizationId]/professionals/[professionalId]/trust-page/[action]/route";

vi.mock("@/modules/authorization/authorization.service", () => ({
  authorizeOrganizationRequest: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue({
    remaining: 50,
    resetAt: new Date(Date.now() + 60000),
  }),
  extractTrustedClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

describe("R3 Digital Trust Page, Slug, Snapshot, vCard & WhatsApp CTA", () => {
  it("normalizes slugs, rejects reserved words, and blocks R6 sections & script injection", () => {
    expect(normalizeAndValidateSlug("Asha-Mehta-MFD")).toBe("asha-mehta-mfd");
    expect(() => normalizeAndValidateSlug("admin")).toThrow();
    expect(() => normalizeAndValidateSlug("api")).toThrow();
    expect(() => normalizeAndValidateSlug("bad--slug")).toThrow();

    expect(
      websiteDraftConfigSchema.safeParse({
        pageTitle: "Asha Mehta",
        headline: "SIP Discipline",
        enabledSections: ["hero", "appointment_cta"],
      }).success
    ).toBe(false);

    expect(
      websiteDraftConfigSchema.safeParse({
        pageTitle: "Asha <script>alert(1)</script>",
        headline: "SIP Discipline",
        enabledSections: ["hero"],
      }).success
    ).toBe(false);
  });

  it("builds safe WhatsApp wa.me links and RFC 6350 escaped vCards without injection", () => {
    const waUrl = buildWhatsAppClickToChatUrl("+91 98765-43210", "Hello Asha");
    expect(waUrl).toBe("https://wa.me/919876543210?text=Hello%20Asha");

    expect(escapeVCardValue("Mehta; Wealth\nNOTE:injected")).toBe(
      "Mehta\\; Wealth\\nNOTE:injected"
    );

    const snapshot = buildTrustPageSnapshot({
      page: {
        id: "tp-1",
        organizationId: "org-1",
        professionalId: "prof-1",
        slug: "asha-mehta",
        publicId: "id_abc123",
        status: "published",
        currentDraftConfig: {},
        draftRevision: 1,
        publishedVersionId: null,
        widgetConfigId: null,
        createdBy: "u-1",
        updatedBy: "u-1",
        archivedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      config: websiteDraftConfigSchema.parse({
        pageTitle: "Asha Mehta MFD",
        headline: "Goal-Based Mutual Fund Distribution",
        enabledSections: ["hero", "credentials", "disclosures", "whatsapp_cta"],
      }),
      trustedContext: {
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
            displayName: "Asha; Mehta",
            businessName: "Mehta Wealth",
            professionalTitle: "MFD",
            biography: "Bio",
            yearsOfExperience: 8,
            location: "Mumbai",
            serviceAreas: [],
            services: ["SIP"],
            targetCustomers: [],
            specializations: [],
            valueProposition: null,
            publicContact: {
              businessEmail: "asha@example.com",
              businessPhone: "+919876543210",
              whatsappBusinessNumber: "+919876543210",
              websiteUrl: "https://arthainvest.in",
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
        credentials: [],
        disclosures: [],
        facts: [],
        assets: [],
        testimonials: [],
        provenance: {
          brandPassportVersionId: "bpv-1",
          credentialVersionIds: [],
          disclosureVersionIds: [],
          factVersionIds: [],
          assetIds: [],
          testimonialIds: [],
        },
      },
      widgetPublicId: null,
    });

    const card = buildDigitalBusinessCard("id_abc123", snapshot);
    expect(card.qrPayloadUrl).toContain("/api/public/identity/id_abc123");

    const vcf = buildVCardDocument("id_abc123", snapshot);
    expect(vcf).toContain("BEGIN:VCARD");
    expect(vcf).toContain("FN:Asha\\; Mehta");
    expect(vcf).toContain("END:VCARD");
  });

  it("enforces R3 RBAC permissions and blocks unauthenticated publishing", async () => {
    expect(hasPermission("viewer", "trust_pages:read")).toBe(true);
    expect(hasPermission("viewer", "trust_pages:publish")).toBe(false);
    expect(hasPermission("agent", "trust_pages:update")).toBe(true);
    expect(hasPermission("agent", "trust_pages:publish")).toBe(false);
    expect(hasPermission("manager", "trust_pages:publish")).toBe(true);

    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new UnauthenticatedError()
    );
    const res = await publishTrustPageRoute(
      new Request(
        "http://localhost/api/organizations/11111111-1111-4111-8111-111111111111/professionals/22222222-2222-4222-8222-222222222222/trust-page/publish",
        { method: "POST", body: JSON.stringify({ expectedRevision: 1 }) }
      ),
      {
        params: Promise.resolve({
          organizationId: "11111111-1111-4111-8111-111111111111",
          professionalId: "22222222-2222-4222-8222-222222222222",
          action: "publish",
        }),
      }
    );
    expect(res.status).toBe(401);
  });
});

