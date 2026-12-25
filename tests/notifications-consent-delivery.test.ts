import { afterEach, describe, expect, it } from "vitest";
import { eventTriggerConfigSchema } from "@/modules/automations/automation.schemas";
import { getWhatsAppCapability } from "@/modules/communications/whatsapp.foundation";
import { evaluateEffectiveConsent } from "@/modules/consent/consent.policy";
import { renderNotificationTemplate } from "@/modules/notifications/delivery/delivery.templates";
import {
  computeDeliveryRetryDelayMs,
  isRetryableDeliveryCategory,
} from "@/modules/notifications/delivery/delivery.retry";
import { getDefaultNotificationPreference } from "@/modules/notifications/notification.preferences";
import { DisabledEmailProvider } from "@/modules/notifications/providers/disabled.provider";
import {
  EmailProviderAmbiguousError,
  EmailProviderHttpError,
  MockEmailProvider,
  ResendEmailProvider,
} from "@/modules/notifications/providers/email.provider";
import { setTestEmailProvider } from "@/modules/notifications/providers/provider.registry";

describe("B8 Notifications, Consent, Providers & Safety", () => {
  afterEach(() => {
    setTestEmailProvider(null);
  });

  it("enforces least-privilege notification preference defaults (in_app enabled, external disabled)", () => {
    expect(getDefaultNotificationPreference("task_assigned", "in_app")).toBe(
      true
    );
    expect(getDefaultNotificationPreference("task_assigned", "email")).toBe(
      false
    );
    expect(getDefaultNotificationPreference("task_assigned", "whatsapp")).toBe(
      false
    );
  });

  it("evaluates consent deterministically by channel, purpose, and latest withdrawal", () => {
    const base = {
      organizationId: "org-1",
      contactId: "contact-1",
      recordedByUserId: "user-1",
      consentSource: "web_form",
      consentTextVersion: "v1",
    };

    const records = [
      {
        id: "c1",
        ...base,
        consentType: "service_communication" as const,
        channel: "email" as const,
        purpose: "service_updates",
        status: "granted" as const,
        grantedAt: new Date("2026-12-01T10:00:00Z"),
        withdrawnAt: null,
        createdAt: new Date("2026-12-01T10:00:00Z"),
      },
      {
        id: "c2",
        ...base,
        consentType: "service_communication" as const,
        channel: "email" as const,
        purpose: "service_updates",
        status: "withdrawn" as const,
        grantedAt: null,
        withdrawnAt: new Date("2026-12-02T10:00:00Z"),
        createdAt: new Date("2026-12-02T10:00:00Z"),
      },
    ];

    const emailEval = evaluateEffectiveConsent(records, {
      consentType: "service_communication",
      channel: "email",
      purpose: "service_updates",
    });
    expect(emailEval.permitted).toBe(false);
    expect(emailEval.status).toBe("withdrawn");

    const whatsappEval = evaluateEffectiveConsent(records, {
      consentType: "whatsapp_communication",
      channel: "whatsapp",
    });
    expect(whatsappEval.permitted).toBe(false);
    expect(whatsappEval.status).toBe("missing");
  });

  it("renders approved internal templates with HTML escaping and rejects unapproved keys", () => {
    const rendered = renderNotificationTemplate("advisor_task_assigned", {
      title: "Review <script>alert(1)</script> portfolio",
      summary: "Client requested callback",
    });
    expect(rendered.html).not.toContain("<script>");
    expect(rendered.html).toContain("&lt;script&gt;");
    expect(rendered.text).toContain("Title: Review <script>");

    expect(() =>
      renderNotificationTemplate("customer_promo_blast", { title: "Buy now" })
    ).toThrow();
  });

  it("classifies email provider errors, keeps disabled provider safe, and never retries ambiguous sends", async () => {
    const disabled = new DisabledEmailProvider();
    expect(disabled.validateConfiguration().valid).toBe(false);
    await expect(disabled.send()).rejects.toThrow();

    const resend = new ResendEmailProvider({});
    expect(resend.validateConfiguration().valid).toBe(false);
    expect(
      resend.classifyError(new EmailProviderHttpError(401)).category
    ).toBe("auth_config");
    expect(
      resend.classifyError(new EmailProviderHttpError(429, 10000)).category
    ).toBe("rate_limit");
    expect(
      resend.classifyError(new EmailProviderAmbiguousError()).category
    ).toBe("ambiguous_outcome");

    expect(isRetryableDeliveryCategory("transient")).toBe(true);
    expect(isRetryableDeliveryCategory("rate_limit")).toBe(true);
    expect(isRetryableDeliveryCategory("ambiguous_outcome")).toBe(false);
    expect(isRetryableDeliveryCategory("auth_config")).toBe(false);

    expect(computeDeliveryRetryDelayMs(1, 5000, 300000)).toBeGreaterThanOrEqual(
      5000
    );

    const mock = new MockEmailProvider();
    const res = await mock.send({
      to: "advisor@example.com",
      subject: "Task",
      text: "Due",
      idempotencyKey: "idem-1",
    });
    expect(res.accepted).toBe(true);
    expect(res.providerMessageId).toBe("mock-msg-1");
  });

  it("keeps WhatsApp explicitly deferred and excludes notification events from automation triggers", () => {
    const wa = getWhatsAppCapability();
    expect(wa.operational).toBe(false);
    expect(wa.requiresMetaBusinessVerification).toBe(true);

    expect(
      eventTriggerConfigSchema.safeParse({
        eventType: "notification.requested",
      }).success
    ).toBe(false);
    expect(
      eventTriggerConfigSchema.safeParse({
        eventType: "follow_up_task.created",
      }).success
    ).toBe(true);
  });
});

