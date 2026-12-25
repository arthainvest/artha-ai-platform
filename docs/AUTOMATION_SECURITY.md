# Artha AI — Automation Security & Loop Prevention

## Authorization & Tenant Isolation

- Permissions: `automations:read` (`owner`, `admin`, `manager`, `agent`, `viewer`), `automations:manage` (`owner`, `admin`), `automations:execute` (`owner`, `admin`, `manager`).
- Background workers never fabricate Clerk sessions; actions execute with trusted `organizationId` from persisted `domain_events` and re-verify active organization status and active assignee memberships.
- Pausing or archiving a rule stops subsequent actions before execution (`RULE_DISABLED_DURING_RUN`), though already committed actions are not rolled back automatically.

## Loop Prevention & Financial Safety

- `origin === "automation"` events do not recursively trigger event-based rules by default.
- `chainDepth > AUTOMATION_MAX_CHAIN_DEPTH` (default `5`) is rejected.
- No-op assignments/priority updates skip redundant mutations and events.
- Automations cannot execute financial transactions, approve knowledge documents, auto-resume AI after handoff, or promote AI-extracted data to `advisor_verified`.

