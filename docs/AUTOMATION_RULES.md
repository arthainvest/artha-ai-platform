# Artha AI — Automation Rules, Conditions & Actions

## Triggers

- **Event:** `{ eventType }` matching `IMPLEMENTED_EVENT_TYPES`.
- **Manual:** `{}` triggered via `POST .../trigger` (`automations:execute`).
- **Scheduled:** `{ scheduleKind: "once", runAt }` or `{ scheduleKind: "interval_minutes", intervalMinutes (15..43200) }`.

## Condition Engine (`src/modules/automations/conditions/`)

Supports `all` / `any` groups (max depth `5`, max `25` conditions), strict type comparisons, exact `BigInt` decimal comparisons for `lead.budgetMin` / `lead.budgetMax`, and allowlisted fields only. Rejects `__proto__`/`constructor`/`prototype`.

## Whitelisted Actions (`src/modules/automations/actions/`)

1. `create_follow_up_task` (reuses `src/modules/tasks/task.service.ts`)
2. `assign_lead`
3. `assign_conversation`
4. `add_lead_note`
5. `update_lead_priority`
6. `request_human_handoff`
7. `pause_conversation_ai`
8. `enqueue_internal_notification` (publishes `notification.requested` for B8; no delivery in B7)

