# Consolidated Backend API Reference (Phase B9)

All organization routes enforce Clerk auth, active org membership, and RBAC.

## Health & Webhooks
- `GET /api/health`, `GET /api/health/ready`, `POST /api/webhooks/clerk`

## Organizations, Members & Audit
- `GET / POST /api/organizations`, `GET / PATCH /api/organizations/[organizationId]`
- `GET /api/organizations/[organizationId]/members`, `PATCH / DELETE .../members/[membershipId]`
- `GET / PATCH /api/organizations/[organizationId]/widget`
- `GET /api/organizations/[organizationId]/audit-logs`

## CRM, Conversations & AI
- `.../contacts/**`, `.../leads/**`, `.../conversations/**`
- `GET / POST .../ai/agents`, `PATCH .../ai/agents/[agentId]`, `POST .../ai/agents/[agentId]/assign`
- `POST .../conversations/[conversationId]/ai/process`

## Knowledge, Automations, Tasks, Notifications & Consent
- `.../knowledge/documents/**`, `.../knowledge/search`
- `.../automations/**`, `.../tasks/**`, `.../notifications/**`
- `.../contacts/[contactId]/consents/**`, `.../communications/deliveries`

## Public Widget (Bearer `wgs_...` Session Token)
- `POST /api/widget/[publicId]/sessions`
- `GET / POST /api/widget/[publicId]/messages`

