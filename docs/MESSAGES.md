# Artha AI — Messages (`src/modules/messages/`)

## Sender Types & Boundaries

`messages.sender_type` uses `messageSenderTypeEnum`:

- `user` — Advisor messages sent through `POST /api/organizations/[organizationId]/conversations/[conversationId]/messages` (`sendAdvisorMessage`). `senderId` is derived strictly from `context.user.id`.
- `contact` — Customer messages ingested only via `appendCustomerMessageInternal()`, which validates `contactId === conversation.contactId`.
- `ai_agent` — AI replies appended only via `appendAiAgentMessageInternal()`, which validates `aiEnabled === true`, `status !== "closed"`, and active `ai_agents` ownership in the same organization.
- `system` — Lifecycle events (`system_event`) recorded only via `appendSystemMessageInternal()`.

Client-supplied `senderType`, `senderId`, `organizationId`, or `conversationId` fields are rejected by `sendAdvisorMessageSchema.strict()`.

## Append-Only Integrity, Idempotency & Pagination

- Messages are append-only; no edit or delete endpoints exist.
- Inserting a message updates `conversations.last_message_at` atomically inside `db.transaction()`.
- When `externalMessageId` is provided, `insertMessageIdempotent()` uses `ON CONFLICT (organization_id, external_message_id) WHERE external_message_id IS NOT NULL DO NOTHING` and returns the existing message (`created: false`).
- `listConversationMessages()` paginates chronologically (`created_at ASC, id ASC`, default `20`, max `100`).

