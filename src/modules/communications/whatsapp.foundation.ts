import { z } from "zod";
import { getEnv } from "@/config/env";

/**
 * Typed Meta WhatsApp Cloud API approved-template message structure.
 * Delivery remains explicitly deferred and disabled in B8.
 */
export const whatsappTemplateMessageSchema = z
  .object({
    templateName: z.string().trim().min(1).max(128),
    languageCode: z.string().trim().min(2).max(16).default("en"),
    purpose: z.enum(["service", "marketing"]),
    bodyParameters: z.array(z.string().trim().max(500)).max(10).default([]),
  })
  .strict();

export type WhatsAppTemplateMessage = z.infer<
  typeof whatsappTemplateMessageSchema
>;

export interface WhatsAppCapabilityContract {
  channel: "whatsapp";
  operational: false;
  deferredReason: string;
  configured: boolean;
  requiresMetaBusinessVerification: true;
  requiresApprovedTemplates: true;
  requiresExplicitWhatsAppOptIn: true;
}

export function getWhatsAppCapability(): WhatsAppCapabilityContract {
  const env = getEnv();
  const hasPlaceholders = Boolean(
    env.WHATSAPP_ACCESS_TOKEN &&
      env.WHATSAPP_PHONE_NUMBER_ID &&
      env.WHATSAPP_BUSINESS_ACCOUNT_ID
  );

  return {
    channel: "whatsapp",
    operational: false,
    deferredReason:
      "WhatsApp Cloud API delivery is deferred; requires Meta Business verification, approved templates, webhook verification, and customer opt-in.",
    configured: Boolean(env.WHATSAPP_ENABLED && hasPlaceholders),
    requiresMetaBusinessVerification: true,
    requiresApprovedTemplates: true,
    requiresExplicitWhatsAppOptIn: true,
  };
}

