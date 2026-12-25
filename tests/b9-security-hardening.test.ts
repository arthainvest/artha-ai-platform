import { afterEach, describe, expect, it, vi } from "vitest";
import { runConfigCheck } from "@/config/config-check";
import { logStructured } from "@/lib/logger";
import { parseJsonBody } from "@/lib/pagination";
import {
  buildRateLimitBucketKey,
  enforceRateLimit,
  extractTrustedClientIp,
} from "@/lib/rate-limit";
import {
  PayloadTooLargeError,
  RateLimitError,
  UnauthenticatedError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { S3CompatibleDocumentStorage } from "@/modules/knowledge/storage/s3-document-storage";
import {
  hashWidgetToken,
  isWidgetOriginAllowed,
} from "@/modules/widget/widget.service";
import { GET as getReady } from "@/app/api/health/ready/route";
import { GET as getAuditLogs } from "@/app/api/organizations/[organizationId]/audit-logs/route";

vi.mock("@/modules/authorization/authorization.service", () => ({
  authorizeOrganizationRequest: vi.fn(),
}));

describe("B9 Security Hardening, Rate Limiting, Widget & Observability", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("isolates rate limit buckets, ignores untrusted proxy headers, and fails closed on sensitive categories", async () => {
    const req = new Request("http://localhost/api/test", {
      headers: { "x-forwarded-for": "203.0.113.10" },
    });
    expect(extractTrustedClientIp(req)).toBe("untrusted-proxy");

    process.env.TRUST_PROXY_HEADERS = "true";
    expect(extractTrustedClientIp(req)).toBe("203.0.113.10");

    const k1 = buildRateLimitBucketKey("ai_process", ["org-1", "user-1"]);
    const k2 = buildRateLimitBucketKey("ai_process", ["org-2", "user-1"]);
    expect(k1).not.toBe(k2);

    const brokenDb = {
      execute: vi.fn().mockRejectedValue(new Error("DB down")),
    };
    await expect(
      enforceRateLimit(
        { category: "ai_process", identityParts: ["org-1"] },
        brokenDb as never
      )
    ).rejects.toThrow(RateLimitError);

    const readRes = await enforceRateLimit(
      { category: "read", identityParts: ["org-1"] },
      brokenDb as never
    );
    expect(readRes.remaining).toBeGreaterThan(0);
  });

  it("rejects oversized JSON request bodies with PayloadTooLargeError (413)", async () => {
    const req = new Request("http://localhost/api/test", {
      method: "POST",
      body: JSON.stringify({ data: "x".repeat(500) }),
    });
    await expect(parseJsonBody(req, 100)).rejects.toThrow(PayloadTooLargeError);
  });

  it("hashes widget tokens and enforces origin allowlists", () => {
    const hash1 = hashWidgetToken("wgs_secret_token");
    const hash2 = hashWidgetToken("wgs_secret_token");
    expect(hash1).toBe(hash2);
    expect(hash1).not.toContain("wgs_secret_token");
    expect(hash1).toHaveLength(64);

    expect(isWidgetOriginAllowed(["https://arthainvest.in"], "https://arthainvest.in")).toBe(true);
    expect(isWidgetOriginAllowed(["https://arthainvest.in"], "https://evil.example")).toBe(false);
    expect(isWidgetOriginAllowed(["https://arthainvest.in"], null)).toBe(false);
  });

  it("validates S3 object storage keys and missing configuration safely", async () => {
    const s3 = new S3CompatibleDocumentStorage();
    expect(s3.validateConfiguration().valid).toBe(false);
    const key = s3.buildObjectKey({
      organizationId: "org_123",
      documentId: "doc_456",
      version: 2,
      extension: "pdf",
    });
    expect(key).toMatch(/^org\/org_123\/knowledge\/doc_456\/v2-.*\.pdf$/);
    await expect(
      s3.save({
        organizationId: "org_123",
        documentId: "doc_456",
        version: 2,
        extension: "pdf",
        content: Buffer.from("pdf"),
      })
    ).rejects.toThrow(/missing configuration/i);
  });

  it("redacts sensitive fields in structured logs and validates config without printing secrets", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    logStructured("info", "test_event", {
      requestId: "req-1",
      apiKey: "sk-secret",
      authorization: "Bearer xyz",
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const logged = String(spy.mock.calls[0]?.[0]);
    expect(logged).not.toContain("sk-secret");
    expect(logged).not.toContain("Bearer xyz");

    vi.stubEnv("NODE_ENV", "production");
    delete process.env.DATABASE_URL;
    const report = runConfigCheck();
    expect(report.valid).toBe(false);
    expect(report.missingRequiredForProduction).toContain("DATABASE_URL");
  });

  it("returns 503 on readiness probe when DB is unconfigured and protects audit-logs endpoint", async () => {
    delete process.env.DATABASE_URL;
    const readyRes = await getReady();
    expect(readyRes.status).toBe(503);
    const readyBody = (await readyRes.json()) as {
      status: string;
      dependencies: { database: string };
    };
    expect(readyBody.status).toBe("not_ready");
    expect(readyBody.dependencies.database).toBe("unavailable");

    vi.mocked(authorizeOrganizationRequest).mockRejectedValueOnce(
      new UnauthenticatedError("Authentication required")
    );
    const auditRes = await getAuditLogs(
      new Request(
        "http://localhost/api/organizations/11111111-1111-4111-8111-111111111111/audit-logs"
      ),
      {
        params: Promise.resolve({
          organizationId: "11111111-1111-4111-8111-111111111111",
        }),
      }
    );
    expect(auditRes.status).toBe(401);
  });
});

