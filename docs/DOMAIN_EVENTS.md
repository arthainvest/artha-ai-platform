# Artha AI — Domain Events & Transactional Outbox (`src/modules/events/`)

## Supported Event Types

- **Contacts:** `contact.created`, `contact.updated`, `contact.archived`
- **Leads:** `lead.created`, `lead.updated`, `lead.status_changed`, `lead.assigned`, `lead.converted`, `lead.lost`
- **Conversations & Messages:** `conversation.created`, `conversation.assigned`, `conversation.closed`, `conversation.reopened`, `conversation.handoff_requested`, `conversation.ai_paused`, `conversation.ai_resumed`, `message.received`, `message.sent`
- **AI & Knowledge:** `ai.intent_classified`, `knowledge.document_approved`, `knowledge.approval_revoked`
- **Automation:** `automation.manual_triggered`
- **Reserved for B8 (not delivered in B7):** `notification.requested`, `follow_up_task.due`

## Correlation, Causation & Sanitization

Every event records `correlationId`, optional `causationId`, `origin` (`api | ai | automation | scheduler`), and `chainDepth`. `validateAndSanitizeEventInput()` enforces a 16 KB payload limit and strips sensitive keys (`password`, `secret`, `token`, `otp`, `pan`, `aadhaar`, etc.).

