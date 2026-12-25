# Task Management (Phase B8)

## Overview
Follow-up tasks are organization-scoped (`follow_up_tasks`) and linked to a contact (`(organization_id, contact_id)`) and optional lead (`(organization_id, lead_id)`).

## Lifecycle & Transitions
- `pending` -> `in_progress`, `completed`, `cancelled`
- `in_progress` -> `pending`, `completed`, `cancelled`
- `completed` -> terminal (cannot be reopened silently)
- `cancelled` -> terminal (cannot generate ordinary reminders)
- Overdue is derived dynamically from `due_at < now()` for active (`pending` / `in_progress`) tasks.

## Authorization & Automation Integration
- `createFollowUpTaskInternal` is shared by both B7 automation (`create_follow_up_task`) and B8 REST APIs.
- Automation tasks use `idempotency_key` (`<runId>:action:<idx>`) enforced by `uq_follow_up_tasks_org_idempotency`.
- Task completion never implies that a financial investment or insurance transaction occurred.

