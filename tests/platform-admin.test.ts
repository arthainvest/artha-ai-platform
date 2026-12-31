import { describe, expect, it } from "vitest";
import {
  hasPlatformPermission,
  PLATFORM_PERMISSIONS,
} from "@/modules/platform-admin/platform.auth";
import {
  grantPlatformRoleSchema,
  platformCredentialDecisionSchema,
} from "@/modules/platform-admin/platform-admin.service";
import {
  PLATFORM_FEATURE_KEYS,
  upsertEntitlementSchema,
} from "@/modules/platform-admin/entitlements.service";
import { PLATFORM_AUTOMATION_TEMPLATES } from "@/modules/platform-admin/automation-templates.service";

describe("R8 Platform Administration, Entitlements & Automation Templates", () => {
  it("separates platform_admin and platform_reviewer permissions strictly", () => {
    for (const perm of PLATFORM_PERMISSIONS) {
      expect(hasPlatformPermission("platform_admin", perm)).toBe(true);
    }

    expect(
      hasPlatformPermission("platform_reviewer", "platform:credential_reviews_decide")
    ).toBe(true);
    expect(
      hasPlatformPermission("platform_reviewer", "platform:content_reviews_decide")
    ).toBe(true);

    // Reviewers cannot manage orgs, roles, policies, or entitlements
    expect(
      hasPlatformPermission("platform_reviewer", "platform:organizations_manage")
    ).toBe(false);
    expect(
      hasPlatformPermission("platform_reviewer", "platform:roles_manage")
    ).toBe(false);
    expect(
      hasPlatformPermission("platform_reviewer", "platform:policies_manage")
    ).toBe(false);
    expect(
      hasPlatformPermission("platform_reviewer", "platform:entitlements_manage")
    ).toBe(false);
  });

  it("prevents platform credential decisions from setting independently_verified", () => {
    expect(
      platformCredentialDecisionSchema.safeParse({
        organizationId: "00000000-0000-4000-8000-000000000001",
        decision: "internally_approved",
        reason: "Verified ARN certificate matches submitted number.",
      }).success
    ).toBe(true);

    expect(
      platformCredentialDecisionSchema.safeParse({
        organizationId: "00000000-0000-4000-8000-000000000001",
        decision: "independently_verified",
        reason: "Attempted bypass.",
      }).success
    ).toBe(false);

    expect(
      grantPlatformRoleSchema.safeParse({
        userId: "00000000-0000-4000-8000-000000000002",
        role: "platform_reviewer",
        reason: "Assigned as compliance reviewer.",
      }).success
    ).toBe(true);
  });

  it("validates feature entitlements and curated automation templates", () => {
    expect(PLATFORM_FEATURE_KEYS).toContain("growth_analytics");
    expect(PLATFORM_FEATURE_KEYS).toContain("automation_templates");

    expect(
      upsertEntitlementSchema.safeParse({
        featureKey: "ai_brand_twin",
        isEnabled: false,
        reason: "Disabled during trial review.",
      }).success
    ).toBe(true);

    expect(PLATFORM_AUTOMATION_TEMPLATES.length).toBeGreaterThanOrEqual(7);
    for (const tpl of PLATFORM_AUTOMATION_TEMPLATES) {
      expect(tpl.actions.length).toBeGreaterThan(0);
      expect(tpl.triggerEventType).toBeTruthy();
    }
  });
});

