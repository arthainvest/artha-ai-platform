# Task Reminders (Phase B8)

## Scheduling
Durable reminders are persisted in `task_reminders` with composite tenant FK `(organization_id, task_id)` and unique `(organization_id, idempotency_key)`.
Supported offsets: `24h_before`, `1h_before`, `at_due` (all UTC).

## Rescheduling, Completion & Cancellation
- Completing or cancelling a task atomically cancels all `pending` and `processing` reminders.
- Rescheduling a task cancels previous pending reminders and schedules new reminders using a new schedule version tag.
- Past offsets are skipped on creation (with a bounded 24-hour grace window for `at_due`) to avoid historical reminder bursts.

## Worker Processing
Before creating a notification, `processClaimedTaskReminder` rechecks:
1. Organization status is `active`.
2. Task status is `pending` or `in_progress`.
3. Current `assigned_user_id` is present and has an `active` membership in the organization.

