# Artha AI — Conversation REST API Reference

All endpoints require Clerk authentication, active organization membership, and the specified RBAC permission.

## Endpoints

| Method & Path | Permission | Description |
| --- | --- | --- |
| `GET /api/organizations/[organizationId]/conversations` | `conversations:read` | Paginated list & filter (`search`, `contactId`, `leadId`, `status`, `channel`, `assignedUserId`, `createdFrom`, `createdTo`) |
| `POST /api/organizations/[organizationId]/conversations` | `conversations:manage` | Create conversation (`201`) |
| `GET /api/organizations/[organizationId]/conversations/[conversationId]` | `conversations:read` | Retrieve conversation detail with contact & lead summary (`200` / `404`) |
| `PATCH /api/organizations/[organizationId]/conversations/[conversationId]` | `conversations:manage` | Update `leadId` or transition `status` (`200` / `422`) |
| `GET /api/organizations/[organizationId]/conversations/[conversationId]/messages` | `conversations:read` | Paginated chronological message history (`200`) |
| `POST /api/organizations/[organizationId]/conversations/[conversationId]/messages` | `conversations:manage` | Send advisor message (`201` new, `200` idempotent duplicate) |
| `POST /api/organizations/[organizationId]/conversations/[conversationId]/assign` | `conversations:assign` | Assign or unassign advisor (`200`) |
| `POST /api/organizations/[organizationId]/conversations/[conversationId]/handoff` | `conversations:manage` (+ `conversations:assign` for other user) | Hand off conversation from AI to human advisor (`200`) |
| `POST /api/organizations/[organizationId]/conversations/[conversationId]/ai/pause` | `conversations:manage` | Pause AI for conversation (`200`) |
| `POST /api/organizations/[organizationId]/conversations/[conversationId]/ai/resume` | `conversations:manage` | Resume AI for non-closed/non-resolved conversation (`200` / `422`) |

## Pagination & Error Codes

- Pagination: `{ data: [], pagination: { page, limit, total, totalPages } }` (`default 20`, `max 100`).
- Errors: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `422 UNPROCESSABLE_ENTITY`, `500 INTERNAL_SERVER_ERROR`.

