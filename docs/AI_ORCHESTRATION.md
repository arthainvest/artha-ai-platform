# Artha AI — AI Orchestration Flow (`src/modules/ai/ai.orchestrator.ts`)

## Execution Steps

1. Validate `conversationId` and optional `idempotencyKey`.
2. If `idempotencyKey` is provided, check `messages` for `external_message_id = "ai-run:<key>"` before calling the provider; return `deduplicated: true` if already processed.
3. Verify conversation exists in `organizationId`, `status` is not `closed` or `resolved`, and `aiEnabled === true`.
4. Resolve active organization agent for `conversation.channel`.
5. Build bounded context (`AI_CONTEXT_MESSAGE_LIMIT`, max `50`) and redact sensitive customer text.
6. Assemble versioned financial-safety prompt and call `AiProvider`.
7. Parse and validate structured JSON output with Zod (`aiModelStructuredOutputSchema`).
8. Evaluate escalation policy and authorize/validate proposed tool calls.
9. Inside `db.transaction()`, re-read the conversation to confirm it was not closed or paused during provider execution, persist the `ai_agent` message idempotently, update `last_message_at`, and record `ai_processed` (and `ai_tool_proposed` if applicable) in `audit_logs`.
10. If escalation is required, invoke B4 `handoffConversation()` and record `ai_escalated`.

