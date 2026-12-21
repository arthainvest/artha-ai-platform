import type {
  ChannelType,
  InboundChannelMessage,
  OutboundChannelMessage,
  OutboundDeliveryResult,
} from "./channel.types";

export interface ChannelAdapter {
  readonly channel: ChannelType;
  readonly isImplemented: boolean;
  normalizeInbound(rawPayload: unknown): InboundChannelMessage;
  sendOutbound(
    message: OutboundChannelMessage
  ): Promise<OutboundDeliveryResult>;
}

