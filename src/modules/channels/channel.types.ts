import type {
  channelTypeEnum,
  messageContentTypeEnum,
} from "@/db/schema/enums";

export type ChannelType = (typeof channelTypeEnum.enumValues)[number];
export type MessageContentType =
  (typeof messageContentTypeEnum.enumValues)[number];

export interface InboundChannelMessage {
  channel: ChannelType;
  externalMessageId: string | null;
  senderExternalId: string | null;
  content: string;
  contentType: MessageContentType;
  metadata: Record<string, unknown>;
  receivedAt: Date;
}

export interface OutboundChannelMessage {
  organizationId: string;
  conversationId: string;
  messageId: string;
  content: string;
  contentType: MessageContentType;
  metadata: Record<string, unknown>;
}

export interface OutboundDeliveryResult {
  delivered: boolean;
  providerMessageId: string | null;
  status: "recorded" | "queued" | "unsupported";
}

