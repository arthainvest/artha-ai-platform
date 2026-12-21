# Artha AI — Human Handoff & AI Controls (`src/modules/handoff/`)

## Human Handoff Workflow

`POST /api/organizations/[organizationId]/conversations/[conversationId]/handoff` (`handoffConversation()`):

1. Requires `conversations:manage` (and `conversations:assign` if assigning to another advisor).
2. Rejects closed conversations (`422`).
3. Idempotently returns `handedOff: false` if AI is already disabled, status is `waiting_advisor`, and `assignedUserId` already matches.
4. Atomically in `db.transaction()`:
   - Sets `aiEnabled = false`, `status = "waiting_advisor"`, and updates `assignedUserId` if provided.
   - Appends a `system_event` message preserving the handoff reason.
   - Records `human_handoff` in `audit_logs`.

## AI Pause & Resume

- `pauseConversationAi()` (`POST .../ai/pause`): Disables `aiEnabled` on non-closed conversations, records a `system_event` and `ai_paused` audit log.
- `resumeConversationAi()` (`POST .../ai/resume`): Re-enables `aiEnabled` **only** when `status` is not `closed` or `resolved` (`422` otherwise). Human handoff never auto-resumes AI.

