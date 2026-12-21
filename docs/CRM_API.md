# Artha AI — CRM REST API Reference

All endpoints require Clerk authentication, active organization membership, and the listed RBAC permission.

## Contacts

| Method & Path | Permission | Description |
| --- | --- | --- |
| `GET /api/organizations/[organizationId]/contacts` | `contacts:read` | Paginated search & filter (`search`, `email`, `phone`, `lifecycleStatus`, `source`, `assignedUserId`, `includeArchived`, `createdFrom`, `createdTo`) |
| `POST /api/organizations/[organizationId]/contacts` | `contacts:create` | Create contact (`201`), returns `{ contact, duplicateWarnings }` |
| `GET /api/organizations/[organizationId]/contacts/[contactId]` | `contacts:read` | Retrieve contact (`200` / `404`) |
| `PATCH /api/organizations/[organizationId]/contacts/[contactId]` | `contacts:update` | Update allowed contact fields (`200`) |
| `DELETE /api/organizations/[organizationId]/contacts/[contactId]` | `contacts:delete` | Archive contact (`200`) |

## Leads & Activities

| Method & Path | Permission | Description |
| --- | --- | --- |
| `GET /api/organizations/[organizationId]/leads` | `leads:read` | Paginated search & filter (`search`, `status`, `priority`, `source`, `assignedUserId`, `contactId`, `productInterest`, `followUpFrom`, `followUpTo`, `createdFrom`, `createdTo`, `includeArchived`) |
| `POST /api/organizations/[organizationId]/leads` | `leads:create` | Create lead (`201`) |
| `GET /api/organizations/[organizationId]/leads/[leadId]` | `leads:read` | Retrieve lead (`200` / `404`) |
| `PATCH /api/organizations/[organizationId]/leads/[leadId]` | `leads:update` | Update lead qualification/details (`200`) |
| `POST /api/organizations/[organizationId]/leads/[leadId]/status` | `leads:update` | Transition lead status (`200` / `422` / `409`) |
| `POST /api/organizations/[organizationId]/leads/[leadId]/assign` | `leads:update` | Assign or unassign lead (`200`) |
| `DELETE /api/organizations/[organizationId]/leads/[leadId]` | `leads:delete` | Archive lead (`200`) |
| `GET /api/organizations/[organizationId]/leads/[leadId]/activities` | `leads:read` | Paginated lead activity timeline (`200`) |
| `POST /api/organizations/[organizationId]/leads/[leadId]/activities` | `leads:update` | Add manual note activity (`201`) |

## Pagination Shape

```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

Default `limit`: `20`. Maximum `limit`: `100`.

## Error Codes

- `400` `VALIDATION_ERROR` — Malformed JSON, invalid UUID, or schema validation failure
- `401` `UNAUTHENTICATED` — Missing or invalid session
- `403` `FORBIDDEN` — Missing organization membership or RBAC permission
- `404` `NOT_FOUND` — Missing or cross-tenant concealed resource
- `409` `CONFLICT` — Duplicate conversion or resource conflict
- `422` `UNPROCESSABLE_ENTITY` — Invalid lead status transition or provenance upgrade
- `500` `INTERNAL_SERVER_ERROR` — Safe generic error

