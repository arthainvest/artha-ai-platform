# Artha AI — Automation REST API Reference

| Method & Path | Permission | Description |
| --- | --- | --- |
| `GET /api/organizations/[organizationId]/automations` | `automations:read` | Paginated rule list (`status`, `triggerType`, `includeArchived`) |
| `POST /api/organizations/[organizationId]/automations` | `automations:manage` | Create draft rule (`201`) |
| `GET /api/organizations/[organizationId]/automations/[automationId]` | `automations:read` | Retrieve rule (`200` / `404`) |
| `PATCH /api/organizations/[organizationId]/automations/[automationId]` | `automations:manage` | Update rule; increments `version` if active (`200`) |
| `DELETE /api/organizations/[organizationId]/automations/[automationId]` | `automations:manage` | Archive rule (`200`) |
| `POST /api/organizations/[organizationId]/automations/[automationId]/activate` | `automations:manage` | Validate & activate rule (`200` / `422`) |
| `POST /api/organizations/[organizationId]/automations/[automationId]/pause` | `automations:manage` | Pause rule (`200`) |
| `POST /api/organizations/[organizationId]/automations/[automationId]/dry-run` | `automations:read` | Simulate rule without DB writes (`200`) |
| `POST /api/organizations/[organizationId]/automations/[automationId]/trigger` | `automations:execute` | Enqueue manual trigger event (`202`) |
| `GET /api/organizations/[organizationId]/automations/[automationId]/runs` | `automations:read` | Paginated run history (`200`) |
| `GET /api/organizations/[organizationId]/automations/runs/[runId]` | `automations:read` | Run detail + action-level execution history (`200`) |

