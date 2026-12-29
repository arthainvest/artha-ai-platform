import { describe, expect, it, vi } from "vitest";
import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";
import { getApprovedBrandContext } from "@/modules/brand-passport/brand-passport.context";
import { evaluateBrandOnboarding } from "@/modules/brand-passport/brand-passport.onboarding";
import { toPublicBrandProjection } from "@/modules/brand-passport/brand-passport.projection";
import { computeBrandContentHash } from "@/modules/brand-passport/brand-passport.repository";
import {
  brandPreferencesSchema,
  profileDataSchema,
  updateBrandDraftSchema,
} from "@/modules/brand-passport/brand-passport.schemas";
import {
  assertValidBrandVersionTransition,
  canTransitionBrandVersion,
} from "@/modules/brand-passport/brand-passport.transitions";

describe("R1 Brand Passport Validation, Lifecycle, Onboarding & Context", () => {
  it("enforces Brand Passport version state machine", () => {
    expect(canTransitionBrandVersion("draft", "submitted")).toBe(true);
    expect(canTransitionBrandVersion("submitted", "approved")).toBe(true);
    expect(canTransitionBrandVersion("submitted", "rejected")).toBe(true);
    expect(canTransitionBrandVersion("approved", "draft")).toBe(false);
    expect(canTransitionBrandVersion("rejected", "approved")).toBe(false);

    expect(() =>
      assertValidBrandVersionTransition("approved", "submitted")
    ).toThrow(UnprocessableEntityError);
  });

  it("rejects unsafe markup, non-HTTPS URLs, invalid hex colors, and override fields", () => {
    expect(
      profileDataSchema.safeParse({
        biography: "Hello <script>alert(1)</script> advisor bio.",
      }).success
    ).toBe(false);

    expect(
      profileDataSchema.safeParse({
        websiteUrl: "http://insecure.example.com",
      }).success
    ).toBe(false);

    expect(
      brandPreferencesSchema.safeParse({
        primaryColor: "red",
      }).success
    ).toBe(false);

    expect(
      updateBrandDraftSchema.safeParse({
        profileData: { displayName: "Asha Mehta" },
        organizationId: "11111111-1111-4111-8111-111111111111",
      }).success
    ).toBe(false);
  });

  it("computes deterministic content hashes independent of key order", () => {
    const h1 = computeBrandContentHash({
      schemaVersion: 1,
      profileData: { displayName: "Asha", location: "Mumbai" },
      brandPreferences: { primaryColor: "#112233" },
      communicationPreferences: { primaryLanguage: "en" },
    });
    const h2 = computeBrandContentHash({
      schemaVersion: 1,
      profileData: { location: "Mumbai", displayName: "Asha" },
      brandPreferences: { primaryColor: "#112233" },
      communicationPreferences: { primaryLanguage: "en" },
    });
    expect(h1).toBe(h2);
  });

  it("derives onboarding progress without implying credential or compliance certification", () => {
    const incomplete = evaluateBrandOnboarding(
      "mfd",
      { displayName: "Asha Mehta" },
      {},
      false
    );
    expect(incomplete.derivedStatus).toBe("in_progress");
    expect(incomplete.missingRequiredFields).toContain("businessName");
    expect(incomplete.readiness.brandingFieldsComplete).toBe(false);

    const ready = evaluateBrandOnboarding(
      "mfd",
      {
        displayName: "Asha Mehta",
        businessName: "Mehta Wealth",
        professionalTitle: "Mutual Fund Distributor",
        biography: "Helping families build disciplined SIP portfolios.",
        location: "Mumbai",
        services: ["SIP Planning"],
        targetCustomers: ["Salaried Professionals"],
        businessEmail: "asha@example.com",
      },
      {
        primaryLanguage: "en",
        communicationTone: "educational",
      },
      false
    );
    expect(ready.derivedStatus).toBe("ready_for_review");
    expect(ready.readiness.brandingFieldsComplete).toBe(true);
    expect(ready.readiness.credentialVerificationPending).toBe(true);
    expect(ready.readiness.websitePublished).toBe(false);
    expect(ready.readiness.complianceCertified).toBe(false);
  });

  it("projects only public allowlisted fields and refuses unapproved draft fallback", async () => {
    const proj = toPublicBrandProjection(
      {
        id: "prof-1",
        organizationId: "org-1",
        userId: "secret-user-id",
        vertical: "mfd",
        displayName: "Asha Mehta",
        professionalTitle: "MFD",
        status: "active",
        onboardingStatus: "completed",
        createdBy: "secret-creator",
        updatedBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        archivedAt: null,
      },
      {
        id: "ver-1",
        organizationId: "org-1",
        brandPassportId: "bp-1",
        versionNumber: 1,
        revision: 1,
        status: "approved",
        schemaVersion: 1,
        profileData: {
          businessName: "Mehta Wealth",
          businessEmail: "asha@example.com",
        },
        brandPreferences: { primaryColor: "#0F172A" },
        communicationPreferences: { primaryLanguage: "en" },
        createdBy: "secret-creator",
        submittedBy: "secret-submitter",
        reviewedBy: "secret-reviewer",
        reviewReason: "Internal review note",
        contentHash: "abc",
        createdAt: new Date(),
        updatedAt: new Date(),
        submittedAt: new Date(),
        reviewedAt: new Date(),
      }
    );

    expect(JSON.stringify(proj)).not.toContain("secret-user-id");
    expect(JSON.stringify(proj)).not.toContain("Internal review note");
    expect(proj.businessName).toBe("Mehta Wealth");

    const mockDb = {
      select: vi
        .fn()
        .mockReturnValueOnce({
          from: () => ({
            where: () => ({
              limit: async () => [{ id: "org-1", status: "active" }],
            }),
          }),
        })
        .mockReturnValueOnce({
          from: () => ({
            where: () => ({
              limit: async () => [
                {
                  id: "prof-1",
                  organizationId: "org-1",
                  status: "draft",
                  vertical: "mfd",
                },
              ],
            }),
          }),
        })
        .mockReturnValueOnce({
          from: () => ({
            where: () => ({
              limit: async () => [
                {
                  id: "bp-1",
                  organizationId: "org-1",
                  professionalId: "prof-1",
                  currentDraftVersionId: "draft-ver-1",
                  approvedVersionId: null,
                },
              ],
            }),
          }),
        }),
    };

    await expect(
      getApprovedBrandContext("org-1", "prof-1", mockDb as never)
    ).rejects.toThrow(UnprocessableEntityError);
  });
});

