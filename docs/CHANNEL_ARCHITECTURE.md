# Artha AI — Channel Architecture (`src/modules/channels/`)

## Adapter Contract

`ChannelAdapter` (`src/modules/channels/channel-adapter.interface.ts`) defines:

- `channel`: `website | whatsapp | instagram | messenger | email | other`
- `isImplemented`: boolean capability flag
- `normalizeInbound(rawPayload)`: validates and normalizes channel-specific payloads into `InboundChannelMessage`
- `sendOutbound(message)`: delivers/records outbound messages and returns `OutboundDeliveryResult`

## Implemented vs Unsupported Channels

- **Implemented:** `WebsiteChannelAdapter` (`website.adapter.ts`, `isImplemented: true`) — validates inbound website payloads and records outbound messages (`status: "recorded"`).
- **Not Implemented (Stubbed):** `whatsapp`, `instagram`, `messenger`, `email`, and `other` are registered in `channel.registry.ts` with `isImplemented: false` and throw `422 UnprocessableEntityError` if invoked. External provider SDKs and webhooks are out of scope for Phase B4.

