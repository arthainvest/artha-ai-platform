# Artha AI — Safe AI Tool Registry (`src/modules/ai/ai-tools/`)

## Permitted Tools

Every tool call from the model is treated as an untrusted proposal, validated with Zod, and checked against the caller's server-side RBAC permissions:

| Tool | Permission | Behavior |
| --- | --- | --- |
| `get_conversation_summary` | `conversations:read` | Executes read-only summary from trusted context |
| `get_contact_summary` | `contacts:read` | Executes read-only summary from trusted context |
| `get_lead_summary` | `leads:read` | Executes read-only summary from trusted context |
| `propose_lead_update` | `leads:update` | Returns validated proposal only (no automatic CRM mutation) |
| `propose_follow_up_task` | `tasks:create` | Returns validated proposal only (no automatic task creation) |
| `request_human_handoff` | `conversations:manage` | Signals escalation to B4 `handoffConversation` |

- Model-supplied `organizationId` or unknown arguments are rejected by `.strict()` Zod schemas.
- `leadExtractionSchema` forbids `advisor_verified` provenance; AI-extracted fields remain `ai_extracted` or `customer_stated`.

