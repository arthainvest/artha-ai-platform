# Artha AI — Knowledge Approval Workflow (`src/modules/knowledge/knowledge.approval.ts`)

## Separation of Duties & Permissions

- `knowledge:manage` (upload, process, update, archive) does **not** grant `knowledge:approve`.
- `knowledge:approve` is required for `approveKnowledgeDocument`, `rejectKnowledgeDocument`, and `revokeKnowledgeApproval`.

## Version-Specific Approval & Revocation

- Approval requires `processingStatus === "completed"` and records `approved_version`, `approved_content_hash`, `approved_by`, and `approved_at`.
- Re-uploading or reprocessing changed content automatically resets `approval_status` to `pending_review` and clears `approved_version` / `approved_content_hash`.
- Revoking approval clears `approved_version` and `approved_content_hash` immediately, removing the document from all RAG retrieval queries.

