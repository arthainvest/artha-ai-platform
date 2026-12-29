import { describe, expect, it } from "vitest";
import {
  ForbiddenError,
  UnprocessableEntityError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import {
  assertValidProfessionalTransition,
  canTransitionProfessionalStatus,
} from "@/modules/professionals/professional.transitions";
import {
  assertEnabledVertical,
  getVerticalDefinition,
  listVerticalDefinitions,
} from "@/modules/verticals/vertical.registry";

describe("R1 Vertical Registry & Professional Lifecycle", () => {
  it("enables MFD vertical and keeps future verticals disabled", () => {
    const enabled = listVerticalDefinitions({ enabledOnly: true });
    expect(enabled.map((v) => v.id)).toEqual(["mfd"]);

    const mfd = assertEnabledVertical("mfd");
    expect(mfd.requiredOnboardingFields).toContain("businessName");
    expect(mfd.supportedCredentialCategories).toContain("amfi_arn");

    expect(getVerticalDefinition("insurance").enabled).toBe(false);
    expect(() => assertEnabledVertical("insurance")).toThrow(
      UnprocessableEntityError
    );
    expect(() =>
      assertEnabledVertical("unknown_vertical" as never)
    ).toThrow(UnprocessableEntityError);
  });

  it("enforces deterministic professional lifecycle transitions", () => {
    expect(canTransitionProfessionalStatus("draft", "active")).toBe(true);
    expect(canTransitionProfessionalStatus("active", "suspended")).toBe(true);
    expect(canTransitionProfessionalStatus("suspended", "active")).toBe(true);
    expect(canTransitionProfessionalStatus("archived", "active")).toBe(false);

    expect(() => assertValidProfessionalTransition("archived", "active")).toThrow(
      UnprocessableEntityError
    );
    expect(() => assertValidProfessionalTransition("active", "active")).toThrow(
      UnprocessableEntityError
    );
  });

  it("restricts agent professional edits to their own linked profile", () => {
    const agentCtx = {
      user: { id: "user-1" },
      role: "agent",
    } as unknown as AuthorizedRequestContext;

    expect(() =>
      assertCanManageProfessional(agentCtx, { userId: "user-1" } as never)
    ).not.toThrow();

    expect(() =>
      assertCanManageProfessional(agentCtx, { userId: "user-2" } as never)
    ).toThrow(ForbiddenError);

    const managerCtx = {
      user: { id: "user-9" },
      role: "manager",
    } as unknown as AuthorizedRequestContext;
    expect(() =>
      assertCanManageProfessional(managerCtx, { userId: "user-2" } as never)
    ).not.toThrow();
  });
});

