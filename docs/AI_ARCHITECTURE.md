# Artha AI — AI Engine Architecture (`src/modules/ai/`)

## Modular Separation of Responsibilities

- `ai.types.ts` / `ai.schemas.ts` / `ai.errors.ts`: Domain types, Zod structured output schemas (intents, lead extraction, tool calls, escalation), and typed error classes (`AiConfigurationError`, `AiProviderError`, `AiOutputValidationError`).
- `ai.providers/`: Provider-agnostic `AiProvider` interface, `AnthropicProvider` (`@anthropic-ai/sdk`), and `provider.registry.ts`.
- `ai.repository.ts`: Organization-scoped agent lookup (`resolveActiveAiAgentForChannel`, `listAiAgentsForOrganization`).
- `ai.context.ts`: Bounded, tenant-isolated conversation context builder with sensitive data redaction.
- `ai.prompts/`: Versioned financial-safety system prompt template (`b5-v1.0.0`) and strict JSON parser.
- `ai.safety.ts`: Sensitive data redaction (PAN, Aadhaar, OTP, UPI PIN, payment cards) and deterministic escalation policy.
- `ai-tools/`: Whitelisted internal tool registry (`tool.registry.ts`, `tool.adapter.ts`) with RBAC and Zod argument validation.
- `ai.orchestrator.ts` / `ai.service.ts`: End-to-end orchestration, state re-verification, persistence via `messages` repository, audit logging, and B4 handoff integration.

## Explicitly Out of Scope (Future Phases)

- Knowledge base ingestion, PDF parsing, embeddings, `pgvector`, and RAG retrieval (Phase B6).
- Public website chat widget authentication and external messaging channels (WhatsApp, Instagram).

