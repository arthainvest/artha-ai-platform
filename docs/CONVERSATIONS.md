# Artha AI — Conversations (`src/modules/conversations/`)

## Lifecycle & Status Transition Matrix

`conversations.status` uses `conversationStatusEnum`:

| From | Allowed Targets |
| --- | --- |
| `open` | `waiting_customer`, `waiting_advisor`, `resolved`, `closed` |
| `waiting_customer` | `open`, `waiting_advisor`, `resolved`, `closed` |
| `waiting_advisor` | `open`, `waiting_customer`, `resolved`, `closed` |
| `resolved` | `open`, `closed` |
| `closed` | `open` *(reopen)* |

- Closing a conversation sets `closedAt` and writes `conversation_closed` to `audit_logs` + a `system_event` message.
- Reopening a `closed` conversation clears `closedAt` (`null`) and writes `conversation_reopened` to `audit_logs` + a `system_event` message.
- Conversations and messages are never hard-deleted.

## Creation, Contact/Lead Association & Isolation

- `createConversation()` verifies `contactId` belongs to `context.organization.id` and is not archived (`404` otherwise).
- If `leadId` is supplied, it verifies the lead belongs to the same organization (`404`) and belongs to the same `contactId` (`422` otherwise).
- Assigning to another user requires `conversations:assign` and an active membership in the same organization.
- Every query filters by `organization_id`, and foreign-tenant UUIDs return `404 NotFoundError` without leaking existence.

