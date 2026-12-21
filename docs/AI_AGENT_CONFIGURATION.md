# Artha AI — AI Agent Configuration (`ai_agents` & `ai_agent_assignments`)

## Resolution & Validation

- `resolveActiveAiAgentForChannel(db, organizationId, channel)` resolves the channel's default assignment (`ai_agent_assignments.is_default = true`) joined with `ai_agents` (`status = 'active'`), or falls back to the organization's earliest active agent.
- `toInternalAiAgentConfig()` validates `status === "active"`, non-empty `modelProvider` and `modelName`, and non-empty `systemPrompt`.
- `GET /api/organizations/[organizationId]/ai/agents` (`ai_agents:read`) returns `SafeAiAgent[]`, omitting `systemPrompt` and internal `configuration`.
- Browsers and customers cannot select an arbitrary agent UUID from another organization.

