# Task, Notification & Consent API (Phase B8)

All endpoints require Clerk authentication, active organization membership, and least-privilege RBAC permissions.

## Follow-Up Tasks
- `GET /api/organizations/[organizationId]/tasks` (`tasks:read`) — supports `status`, `priority`, `assignedUserId`, `assignedToMe`, `contactId`, `leadId`, `dueFrom`, `dueTo`, `overdue`, `upcoming`, `search`, `source`, `page`, `limit`.
- `POST /api/organizations/[organizationId]/tasks` (`tasks:create`)
- `GET /api/organizations/[organizationId]/tasks/[taskId]` (`tasks:read`)
- `PATCH /api/organizations/[organizationId]/tasks/[taskId]` (`tasks:update`)
- `POST /api/organizations/[organizationId]/tasks/[taskId]/assign` (`tasks:assign`)
- `POST /api/organizations/[organizationId]/tasks/[taskId]/complete` (`tasks:complete`)
- `POST /api/organizations/[organizationId]/tasks/[taskId]/cancel` (`tasks:cancel`)
- `POST /api/organizations/[organizationId]/tasks/[taskId]/reschedule` (`tasks:update`)

## Notifications & Preferences (Recipient-Isolated)
- `GET /api/organizations/[organizationId]/notifications` (`notifications:read`)
- `GET /api/organizations/[organizationId]/notifications/unread-count` (`notifications:read`)
- `POST /api/organizations/[organizationId]/notifications/read-all` (`notifications:manage_own`)
- `POST /api/organizations/[organizationId]/notifications/[notificationId]/read` (`notifications:manage_own`)
- `POST /api/organizations/[organizationId]/notifications/[notificationId]/archive` (`notifications:manage_own`)
- `GET / PATCH /api/organizations/[organizationId]/notifications/preferences` (`notifications:read` / `notifications:manage_own`)

## Consent & Delivery History
- `GET / POST /api/organizations/[organizationId]/contacts/[contactId]/consents` (`consent:read` / `consent:manage`)
- `POST /api/organizations/[organizationId]/contacts/[contactId]/consents/withdraw` (`consent:manage`)
- `GET /api/organizations/[organizationId]/communications/deliveries` (`communications:read`)

