# Internal Notification System (Phase B8)

## Architecture
In-app notifications are persisted in `notifications` and strictly isolated by `(organization_id, recipient_user_id)`.
Administrative roles cannot read or manage another user's personal notification inbox.

## Notification Types
- `task_assigned`, `task_reassigned`, `task_due_soon`, `task_due`, `task_overdue`
- `lead_assigned`, `conversation_assigned`, `human_handoff_requested`
- `automation_notification`, `automation_failed`

## Notification Preferences
`notification_preferences` stores `(organization_id, user_id, notification_type, channel, enabled)`.
- Default for `in_app`: `true` (enabled).
- Default for external channels (`email`, `whatsapp`, `sms`): `false` (disabled).

