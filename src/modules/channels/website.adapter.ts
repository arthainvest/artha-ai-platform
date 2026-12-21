import { z } from "zod";
import { ValidationError } from "@/modules/authorization/authorization.errors";
import type { ChannelAdapter } from "./channel-adapter.interface";
import type {
  InboundChannelMessage,
  OutboundDeliveryResult,
} from "./channel.types";

const websiteInboundSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, "Message content is required")
      .max(10000, "Message content must be at most 10000 characters"),
    contentType: z.enum(["text", "markdown", "structured"]).default("text"),
    externalMessageId: z.string().trim().min(1).max(200).nullish(),
    senderExternalId: z.string().trim().min(1).max(200).nullish(),
    metadata: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

/**
 * Website chat channel adapter foundation.
 * Normalizes inbound payloads and records outbound messages for polling/widget retrieval.
 */
export class WebsiteChannelAdapter implements ChannelAdapter {
  public readonly channel = "website" as const;
  public readonly isImplemented = true;

  public normalizeInbound(rawPayload: unknown): InboundChannelMessage {
    const parsed = websiteInboundSchema.safeParse(rawPayload);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues.map((i) => i.message).join("; ")
      );
    }

    return {
      channel: "website",
      externalMessageId: parsed.data.externalMessageId ?? null,
      senderExternalId: parsed.data.senderExternalId ?? null,
      content: parsed.data.content,
      contentType: parsed.data.contentType,
      metadata: parsed.data.metadata,
      receivedAt: new Date(),
    };
  }

  public async sendOutbound(): Promise<OutboundDeliveryResult> {
    return {
      delivered: true,
      providerMessageId: null,
      status: "recorded",
    };
  }
}

export const websiteChannelAdapter = new WebsiteChannelAdapter();

