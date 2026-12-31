import { describe, expect, it, vi } from "vitest";
import { UnauthenticatedError } from "@/modules/authorization/authorization.errors";
import { requireAuthenticatedUser } from "@/modules/authorization/authorization.service";
import { GET as authMeRoute } from "@/app/api/auth/me/route";
import { bootstrapPlatformAdmin } from "@/modules/platform-admin/bootstrap.cli";
import { escapeCsvCell } from "@/modules/growth-reports/report.service";
import { escapeVCardValue } from "@/modules/trust-pages/public-profile.service";
import { normalizeTextForCompliance } from "@/modules/compliance/rule-engine";

vi.mock("@/modules/authorization/authorization.service", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/modules/authorization/authorization.service")
    >();
  return {
    ...actual,
    requireAuthenticatedUser: vi.fn(),
  };
});

describe("R9 Security Hardening & Regression Suite", () => {
  it("fails closed with 401 on /api/auth/me when unauthenticated", async () => {
    vi.mocked(requireAuthenticatedUser).mockRejectedValue(
      new UnauthenticatedError("Authentication required")
    );
    const res = await authMeRoute();
    expect(res.status).toBe(401);
  });

  it("rejects platform admin bootstrap without explicit userId and valid operator reason", async () => {
    await expect(
      bootstrapPlatformAdmin({ userId: "", reason: "short" })
    ).rejects.toThrow(/Explicit userId and operator reason/);
  });

  it("neutralizes CSV formula injection, vCard CRLF injection, and zero-width compliance evasions", () => {
    expect(escapeCsvCell("=HYPERLINK(\"http://evil\",\"x\")")).toBe(
      `"'=HYPERLINK(""http://evil"",""x"")"`
    );
    expect(escapeVCardValue("Name\r\nEMAIL:evil@x.com")).toBe(
      "Name\\nEMAIL:evil@x.com"
    );
    expect(normalizeTextForCompliance("100%\u200B   risk\uFEFF-free")).toBe(
      "100% risk-free"
    );
  });
});

