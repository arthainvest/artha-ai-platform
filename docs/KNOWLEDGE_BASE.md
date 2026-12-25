# Artha AI — Knowledge Base (`src/modules/knowledge/`)

## Document Management & Lifecycle

Documents are stored in `knowledge_documents` and chunked into `knowledge_chunks` with strict `organization_id` tenant scoping and composite foreign keys (`fk_knowledge_chunks_org_document`).

- **Processing Status:** `pending` → `processing` → `completed` | `failed` (atomic claim via `claimDocumentForProcessing()`).
- **Approval Status:** `pending_review` → `approved` | `rejected` | `archived`.
- **Versioning:** Uploading or ingesting changed content (`content_hash` mismatch) increments `version` and invalidates prior `approved_version` / `approved_content_hash` until re-approved.
- **Archival:** `DELETE /documents/[documentId]` sets `archived_at` and `approval_status = "archived"` inside a transaction, excluding the document from all retrieval queries without destroying audit history.

