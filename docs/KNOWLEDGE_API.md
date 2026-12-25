# Artha AI — Knowledge REST API Reference

All endpoints require Clerk authentication, active organization membership, and the specified RBAC permission.

| Method & Path | Permission | Description |
| --- | --- | --- |
| `GET /api/organizations/[organizationId]/knowledge/documents` | `knowledge:read` | Paginated list (`knowledge:manage` sees all; `knowledge:read` sees approved active docs only) |
| `POST /api/organizations/[organizationId]/knowledge/documents` | `knowledge:manage` | Create document metadata (`201`) |
| `GET /api/organizations/[organizationId]/knowledge/documents/[documentId]` | `knowledge:read` | Retrieve document (`200` / `404`) |
| `PATCH /api/organizations/[organizationId]/knowledge/documents/[documentId]` | `knowledge:manage` | Update metadata (`200`) |
| `DELETE /api/organizations/[organizationId]/knowledge/documents/[documentId]` | `knowledge:manage` | Archive document (`200`) |
| `POST /api/organizations/[organizationId]/knowledge/documents/[documentId]/upload` | `knowledge:manage` | Upload `multipart/form-data` (`file`) or JSON `{ content, mimeType }` (`200`) |
| `POST /api/organizations/[organizationId]/knowledge/documents/[documentId]/process` | `knowledge:manage` | Extract text, chunk, and generate embeddings (`200` / `409` if already processing) |
| `POST /api/organizations/[organizationId]/knowledge/documents/[documentId]/approve` | `knowledge:approve` | Approve processed version (`200` / `422`) |
| `POST /api/organizations/[organizationId]/knowledge/documents/[documentId]/reject` | `knowledge:approve` | Reject with `{ reason }` (`200`) |
| `POST /api/organizations/[organizationId]/knowledge/documents/[documentId]/revoke` | `knowledge:approve` | Revoke approval with `{ reason }` (`200` / `422`) |
| `GET /api/organizations/[organizationId]/knowledge/documents/[documentId]/chunks` | `knowledge:read` | Paginated chunks without raw embedding vectors (`200`) |
| `POST /api/organizations/[organizationId]/knowledge/search` | `knowledge:read` | Authorized internal hybrid search (`200`) |

