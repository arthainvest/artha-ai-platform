import { afterEach, describe, expect, it, vi } from "vitest";
import { BRAND_CONFIG } from "@/config/brand";
import {
  filterPlatformNavigation,
  filterWorkspaceNavigation,
  isNavItemActive,
} from "@/config/navigation";
import { apiClient } from "@/lib/api/client";
import {
  ApiClientError,
  normalizeHttpError,
  normalizeThrownError,
} from "@/lib/api/errors";
import { hasClientPermission } from "@/lib/auth/client-permissions";
import {
  assertDevPreviewEnabled,
  getDevPreviewData,
  isDevPreviewEnabled,
} from "@/lib/dev/fixtures";
import { createAppQueryClient } from "@/lib/query/client";
import {
  clearIdentityScopedCache,
  queryKeys,
} from "@/lib/query/keys";

describe("Phase F0 — Centralized Brand Configuration", () => {
  it("exposes provisional Artha AI branding without secrets", () => {
    expect(BRAND_CONFIG.internalName).toBe("Artha AI");
    expect(BRAND_CONFIG.displayName).toBe("Artha AI");
    expect(BRAND_CONFIG.isProvisional).toBe(true);
    expect(BRAND_CONFIG.company.legalName).toBe("ArthaInvest Capital");
    expect(JSON.stringify(BRAND_CONFIG)).not.toMatch(/sk_live|sk_test|postgres:\/\//i);
  });
});

describe("Phase F0 — API Error Normalization & Client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes backend error envelopes across HTTP statuses", () => {
    const valErr = normalizeHttpError(400, {
      error: { code: "VALIDATION_ERROR", message: "Invalid ARN" },
    });
    expect(valErr).toBeInstanceOf(ApiClientError);
    expect(valErr.kind).toBe("validation");
    expect(valErr.code).toBe("VALIDATION_ERROR");
    expect(valErr.isRetryable).toBe(false);

    const revErr = normalizeHttpError(409, {
      error: { code: "CONFLICT", message: "Stale expectedRevision" },
    });
    expect(revErr.kind).toBe("stale_revision");

    const entErr = normalizeHttpError(403, {
      error: { code: "FORBIDDEN", message: "Feature entitlement disabled" },
    });
    expect(entErr.kind).toBe("feature_disabled");

    const rateErr = normalizeHttpError(
      429,
      { error: { code: "RATE_LIMIT_EXCEEDED", message: "Slow down" } },
      "45"
    );
    expect(rateErr.kind).toBe("rate_limited");
    expect(rateErr.retryAfterSeconds).toBe(45);

    const providerErr = normalizeHttpError(503, {});
    expect(providerErr.kind).toBe("provider_unavailable");
    expect(providerErr.isRetryable).toBe(true);
  });

  it("normalizes AbortError and network failures safely", () => {
    const abortErr = new DOMException("Aborted", "AbortError");
    const normalizedAbort = normalizeThrownError(abortErr);
    expect(normalizedAbort.kind).toBe("aborted");
    expect(normalizedAbort.code).toBe("REQUEST_ABORTED");

    const netErr = normalizeThrownError(new TypeError("Failed to fetch"));
    expect(netErr.kind).toBe("network_error");
    expect(netErr.isRetryable).toBe(true);
  });

  it("sends same-origin requests with Idempotency-Key and handles cancellation", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const res = await apiClient.post<{ ok: boolean }>(
      "/api/organizations/org-1/contents",
      { title: "Test" },
      { idempotencyKey: "idem-123", signal: controller.signal }
    );

    expect(res).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe("same-origin");
    expect(init.signal).toBe(controller.signal);
    const headers = init.headers as Headers;
    expect(headers.get("Idempotency-Key")).toBe("idem-123");
    expect(headers.get("Content-Type")).toBe("application/json");
  });
});

describe("Phase F0 — Query Key Isolation", () => {
  it("scopes organization and professional keys distinctly", () => {
    const keyA = queryKeys.org("org-a").professional("prof-1").brandPassport();
    const keyB = queryKeys.org("org-b").professional("prof-1").brandPassport();
    const keyC = queryKeys.org("org-a").professional("prof-2").brandPassport();

    expect(keyA).not.toEqual(keyB);
    expect(keyA).not.toEqual(keyC);
  });

  it("clears all cached data on identity reset", () => {
    const qc = createAppQueryClient();
    qc.setQueryData(queryKeys.org("org-a").detail(), { id: "org-a" });
    expect(qc.getQueryData(queryKeys.org("org-a").detail())).toBeDefined();

    clearIdentityScopedCache(qc);
    expect(qc.getQueryData(queryKeys.org("org-a").detail())).toBeUndefined();
  });
});

describe("Phase F0 — Permission & Entitlement Navigation", () => {
  it("filters workspace navigation by role and feature entitlements", () => {
    const ownerAll = filterWorkspaceNavigation({ role: "owner" });
    expect(ownerAll.some((i) => i.id === "content-studio")).toBe(true);
    expect(ownerAll.some((i) => i.id === "automation")).toBe(true);

    const viewerRestricted = filterWorkspaceNavigation({ role: "viewer" });
    expect(viewerRestricted.some((i) => i.id === "automation")).toBe(false);
    expect(viewerRestricted.some((i) => i.id === "overview")).toBe(true);

    const disabledContent = filterWorkspaceNavigation({
      role: "owner",
      entitlements: { content_studio: false },
    });
    expect(disabledContent.some((i) => i.id === "content-studio")).toBe(false);

    expect(hasClientPermission("viewer", "organization:delete")).toBe(false);
    expect(hasClientPermission("owner", "organization:delete")).toBe(true);
  });

  it("filters platform navigation strictly by platformRole", () => {
    expect(filterPlatformNavigation(null)).toEqual([]);

    const reviewerNav = filterPlatformNavigation("platform_reviewer");
    expect(reviewerNav.some((i) => i.id === "platform-credential-reviews")).toBe(
      true
    );
    expect(reviewerNav.some((i) => i.id === "platform-organizations")).toBe(
      false
    );

    const adminNav = filterPlatformNavigation("platform_admin");
    expect(adminNav.some((i) => i.id === "platform-organizations")).toBe(true);
    expect(adminNav.some((i) => i.id === "platform-audit")).toBe(true);
  });

  it("detects active routes accurately", () => {
    expect(isNavItemActive("/workspace", "/workspace")).toBe(true);
    expect(isNavItemActive("/workspace/leads", "/workspace")).toBe(false);
    expect(isNavItemActive("/workspace/leads/123", "/workspace/leads")).toBe(
      true
    );
  });
});

describe("Phase F0 — Development Fixture Safety & Production Lockout", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("blocks development preview and fixtures outside development mode", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(isDevPreviewEnabled()).toBe(false);
    expect(() => assertDevPreviewEnabled()).toThrow();
    expect(() => getDevPreviewData()).toThrow();

    vi.stubEnv("NODE_ENV", "test");
    expect(isDevPreviewEnabled()).toBe(false);
    expect(() => getDevPreviewData()).toThrow();
  });

  it("allows synthetic preview fixtures only in development mode", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(isDevPreviewEnabled()).toBe(true);
    const data = getDevPreviewData();
    expect(data.organization.name).toContain("Synthetic");
    expect(data.credential.verificationStatus).toBe("internally_approved");
  });
});

