import { describe, expect, it, vi } from "vitest";
import { ForbiddenError } from "@/modules/authorization/authorization.errors";
import { requirePlatformActor } from "@/modules/platform-admin/platform.auth";
import { GET as platformMeRoute } from "@/app/api/platform/me/route";
import { GET as platformOrgsRoute } from "@/app/api/platform/organizations/route";
import { POST as platformRolesRoute } from "@/app/api/platform/roles/route";
import { GET as platformOpsRoute } from "@/app/api/platform/operations/route";
import { GET as platformAuditRoute } from "@/app/api/platform/audit/route";

vi.mock("@/modules/platform-admin/platform.auth", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/modules/platform-admin/platform.auth")>();
  return {
    ...actual,
    requirePlatformActor: vi.fn(),
  };
});

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue({
    remaining: 50,
    resetAt: new Date(Date.now() + 60000),
  }),
  extractTrustedClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

describe("R8 Platform Administration API Security", () => {
  it("denies ordinary organization users with 403 on all /api/platform/* endpoints", async () => {
    vi.mocked(requirePlatformActor).mockRejectedValue(
      new ForbiddenError("Active platform membership is required")
    );

    expect((await platformMeRoute()).status).toBe(403);
    expect((await platformOrgsRoute()).status).toBe(403);
    expect(
      (
        await platformRolesRoute(
          new Request("http://localhost/api", { method: "POST", body: "{}" })
        )
      ).status
    ).toBe(403);
    expect((await platformOpsRoute()).status).toBe(403);
    expect((await platformAuditRoute()).status).toBe(403);
  });
});

