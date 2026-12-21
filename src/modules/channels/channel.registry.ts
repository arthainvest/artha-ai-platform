import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";
import type { ChannelAdapter } from "./channel-adapter.interface";
import type {
  ChannelType,
  InboundChannelMessage,
  OutboundDeliveryResult,
} from "./channel.types";
import { websiteChannelAdapter } from "./website.adapter";

class UnsupportedChannelAdapter implements ChannelAdapter {
  public readonly isImplemented = false;

  constructor(public readonly channel: ChannelType) {}

  public normalizeInbound(): InboundChannelMessage {
    throw new UnprocessableEntityError(
      `Channel adapter "${this.channel}" is not implemented in this phase`
    );
  }

  public async sendOutbound(): Promise<OutboundDeliveryResult> {
    throw new UnprocessableEntityError(
      `Channel adapter "${this.channel}" is not implemented in this phase`
    );
  }
}

const CHANNEL_ADAPTERS: Readonly<Record<ChannelType, ChannelAdapter>> = {
  website: websiteChannelAdapter,
  whatsapp: new UnsupportedChannelAdapter("whatsapp"),
  instagram: new UnsupportedChannelAdapter("instagram"),
  messenger: new UnsupportedChannelAdapter("messenger"),
  email: new UnsupportedChannelAdapter("email"),
  other: new UnsupportedChannelAdapter("other"),
};

export function getChannelAdapter(channel: ChannelType): ChannelAdapter {
  return CHANNEL_ADAPTERS[channel];
}

export function listChannelCapabilities(): Array<{
  channel: ChannelType;
  isImplemented: boolean;
}> {
  return Object.values(CHANNEL_ADAPTERS).map((adapter) => ({
    channel: adapter.channel,
    isImplemented: adapter.isImplemented,
  }));
}

