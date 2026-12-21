# Artha AI — AI Provider Integration

## Anthropic Claude Provider (`src/modules/ai/ai.providers/anthropic.provider.ts`)

- Uses `@anthropic-ai/sdk` (`1.23.0`).
- Reads `ANTHROPIC_API_KEY` exclusively on the server via `getAnthropicApiKey()`. Never stored in PostgreSQL or exposed to browser code.
- Configurable timeout (`ANTHROPIC_TIMEOUT_MS`, default `25000`), default model (`ANTHROPIC_DEFAULT_MODEL`), and token/temperature settings.
- **Controlled Retry:** Retries only transient failures (`408`, `429`, `500`, `502`, `503`, `504`, `529`, and network timeouts) up to 2 times with exponential backoff. Non-retryable errors (`401`/`403`) fail immediately as `AiProviderError`.
- **Live Integration Status:** Pending manual configuration of `ANTHROPIC_API_KEY` in `.env.local`. All Phase B5 unit tests mock the provider boundary.

