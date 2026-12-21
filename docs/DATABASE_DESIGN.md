# Artha AI — Database Design (Backend Phase B1)

## 1. Database Architecture

Artha AI uses **PostgreSQL** (compatible with local PostgreSQL and serverless **Neon PostgreSQL**) managed via **Drizzle ORM** (`drizzle-orm/postgres-js`) and **Drizzle Kit**.

- **Primary Keys:** UUIDv4 (`uuid().defaultRandom().primaryKey()`) across all tables for safe distributed ID generation and non-enumerable identifiers.
- **Timestamps:** Stored in UTC (`timestamp(..., { withTimezone: true, mode: "date" })`).
- **Monetary Values:** Exact `NUMERIC(18, 2)` (`budget_min`, `budget_max`) with `budget_currency` (ISO 4217 3-char code, default `INR`) and `budget_provenance` (`unverified`, `ai_extracted`, `customer_stated`, `advisor_verified`). Floating-point types are never used for money.
- **Enums:** PostgreSQL `pgEnum` types centralized in `src/db/schema/enums.ts` to avoid circular imports.
- **JSONB Usage:** Restricted to genuinely flexible structures (`organizations.settings`, `contacts.metadata`, `lead_activities.metadata`, `financial_products.approved_information`, `messages.metadata`, `ai_agents.configuration`, `knowledge_chunks.metadata`, `automation_rules.trigger_config/conditions/actions`, `automation_runs.trigger_event/execution_context`, `audit_logs.metadata`).

## 2. Domain Models (19 Tables)

| Domain | Tables | File |
| --- | --- | --- |
| Tenancy & Identity | `organizations`, `users`, `organization_memberships` | `organizations.ts`, `users.ts`, `memberships.ts` |
| CRM | `contacts`, `leads`, `lead_activities` | `contacts.ts`, `leads.ts` |
| Financial Catalog | `product_categories`, `financial_products` | `products.ts` |
| Messaging | `conversations`, `messages` | `conversations.ts`, `messages.ts` |
| AI Orchestration | `ai_agents`, `ai_agent_assignments` | `ai-agents.ts` |
| Knowledge Base | `knowledge_documents`, `knowledge_chunks` | `knowledge-base.ts` |
| Automation | `automation_rules`, `automation_runs` | `automations.ts` |
| Operations & Compliance | `follow_up_tasks`, `consent_records`, `audit_logs` | `tasks.ts`, `consent.ts`, `audit.ts` |

## 3. Organization Isolation & Cross-Organization Integrity

- Every tenant-owned table includes `organization_id` referencing `organizations.id` (`ON DELETE CASCADE`).
- **Composite Foreign Keys:** Parent tables expose `UNIQUE (organization_id, id)` constraints, and child tables reference `(organization_id, <parent_id>)` via composite foreign keys (e.g., `fk_leads_org_contact`, `fk_conversations_org_lead`, `fk_messages_org_conversation`, `fk_follow_up_tasks_org_contact`, `fk_consent_records_org_contact`, `fk_ai_agent_assignments_org_agent`, `fk_knowledge_chunks_org_document`, `fk_automation_runs_org_rule`, `fk_financial_products_org_category`).
- This prevents accidental cross-organization references at the database level, even if an application query passes a mismatched UUID.
- **Note on Authorization:** Database foreign keys and indexes do not replace application-level RBAC and tenant-scoped query enforcement (planned for Phase B2). Row-Level Security (RLS) is not enabled in Phase B1.

## 4. Key Constraints & Indexing Strategy

- **Case-insensitive user email uniqueness:** `uq_users_email_lower` on `lower(email)`.
- **Shared contact details allowed:** `contacts` uses non-unique partial indexes on `(organization_id, lower(email))` and `(organization_id, phone)` so family/household contacts can share contact channels while preserving fast lookup.
- **Single default AI agent per channel:** Partial unique index `uq_ai_agent_assignments_org_channel_default` on `(organization_id, channel) WHERE is_default = true`.
- **External message deduplication:** Partial unique index `uq_messages_org_external_id` on `(organization_id, external_message_id) WHERE external_message_id IS NOT NULL`.
- **Automation idempotency:** Unique index `uq_automation_runs_org_idempotency` on `(organization_id, idempotency_key)`.
- **Monetary & consent checks:** `CHECK` constraints enforce non-negative budgets, `budget_min <= budget_max`, non-negative `chunk_index`, and required `granted_at` / `withdrawn_at` timestamps for consent records.

## 5. Important Design Trade-offs

- **No `pgvector` column in Phase B1:** `knowledge_chunks` omits a `vector` column until embedding provider dimensions and Neon `pgvector` extension availability are finalized.
- **No blanket `deleted_at` columns:** Soft deletion is not added to every table prematurely; lifecycle `status` enums (`archived`, `inactive`, `closed`) handle domain retention cleanly.
- **Single-org scope on `external_message_id`:** `uq_messages_org_external_id` assumes external message IDs are unique within an organization. If two channels in the same org ever collide on external IDs, `channel` can be added to the index in a future migration.

