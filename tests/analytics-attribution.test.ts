import { describe, expect, it } from "vitest";
import { hasPermission } from "@/modules/authorization/roles";
import {
  publicAnalyticsEventSchema,
  createCampaignLinkSchema,
} from "@/modules/analytics/analytics.schemas";
import {
  computePeriodComparison,
  computeRate,
  METRIC_DEFINITIONS,
  resolveDateRange,
} from "@/modules/analytics/metrics.registry";
import { hashSessionToken } from "@/modules/attribution/attribution.service";
import { escapeCsvCell } from "@/modules/growth-reports/report.service";

describe("R7 Growth Attribution, Metrics Registry & Privacy", () => {
  it("allows only safe public interaction events and blocks fabricated business outcome events", () => {
    expect(
      publicAnalyticsEventSchema.safeParse({
        eventType: "trust_page.viewed",
        sessionToken: "sess_opaque_123456789",
        sessionConsentGranted: true,
      }).success
    ).toBe(true);

    // Public callers cannot fabricate lead conversions or appointment completions
    expect(
      publicAnalyticsEventSchema.safeParse({
        eventType: "lead.converted",
      }).success
    ).toBe(false);
    expect(
      publicAnalyticsEventSchema.safeParse({
        eventType: "appointment.completed",
      }).success
    ).toBe(false);
  });

  it("computes zero-denominator rates and period comparisons safely without infinite growth", () => {
    expect(computeRate(5, 20)).toBe(0.25);
    expect(computeRate(5, 0)).toBeNull();
    expect(computePeriodComparison(10, 0)).toEqual({
      current: 10,
      previous: 0,
      absoluteChange: 10,
      percentageChange: null,
    });
    expect(computePeriodComparison(15, 10)).toEqual({
      current: 15,
      previous: 10,
      absoluteChange: 5,
      percentageChange: 50,
    });
  });

  it("resolves month/timezone date ranges cleanly and exposes metric limitations", () => {
    const now = new Date("2026-06-15T12:00:00.000Z");
    const prevMonth = resolveDateRange({
      preset: "previous_month",
      timezone: "Asia/Kolkata",
      now,
    });
    expect(prevMonth.startUtc.toISOString()).toBe("2026-04-30T18:30:00.000Z");
    expect(prevMonth.endUtc.toISOString()).toBe("2026-05-31T18:30:00.000Z");
    expect(METRIC_DEFINITIONS.whatsapp_cta_clicks?.limitations).toContain(
      "Does not imply WhatsApp messages were sent"
    );
  });

  it("prevents CSV formula injection, hashes session tokens, and enforces RBAC", () => {
    expect(escapeCsvCell("=CMD|'/C calc'!A0")).toBe(`"'=CMD|'/C calc'!A0"`);
    expect(escapeCsvCell("+123")).toBe(`"'+123"`);
    expect(escapeCsvCell("Normal Text")).toBe(`"Normal Text"`);

    const h1 = hashSessionToken("opaque-session-token-123");
    expect(h1).toHaveLength(64);
    expect(h1).not.toBe("opaque-session-token-123");

    expect(
      createCampaignLinkSchema.safeParse({
        destinationType: "trust_page",
        utmSource: "linkedin",
      }).success
    ).toBe(true);

    expect(hasPermission("owner", "analytics:read_organization")).toBe(true);
    expect(hasPermission("agent", "analytics:read")).toBe(true);
    expect(hasPermission("agent", "analytics:read_organization")).toBe(false);
    expect(hasPermission("viewer", "growth_reports:generate")).toBe(false);
  });
});

