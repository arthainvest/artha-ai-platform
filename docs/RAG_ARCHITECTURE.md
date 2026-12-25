# Artha AI — RAG Architecture (`src/modules/knowledge/retrieval/`)

## Hybrid Retrieval

1. **Vector Search (`vector-search.ts`):** `pgvector` `cosineDistance` over `knowledge_chunks.embedding` (`vector(1536)`).
2. **Lexical Search (`lexical-search.ts`):** PostgreSQL `to_tsvector('english', content) @@ websearch_to_tsquery('english', query)` backed by GIN index `idx_knowledge_chunks_content_fts`.
3. **Database-Level Filtering:** Both searches enforce `organization_id`, `archived_at IS NULL`, `processing_status = 'completed'`, `approval_status = 'approved'`, and `chunk.document_version = document.approved_version`.
4. **Hybrid Rank Fusion (`hybrid-search.ts`):** Reciprocal Rank Fusion (`RRF_K = 60`), deduplicating by `chunkId` and bounding results by `RAG_TOP_K` (default 6) and `RAG_MAX_CONTEXT_CHARS` (default 12,000).
5. **Lexical-Only Fallback:** If the embedding provider is unavailable, `retrieveApprovedKnowledge()` falls back to `mode: "lexical_only"` without mislabeling it as semantic retrieval.

## Citations & Orchestrator Integration

- `retrieveApprovedKnowledge()` assigns controlled `sourceId`s (`SRC-1`, `SRC-2`, ...) and never exposes `storage_path`.
- `validateModelCitations()` discards any citation IDs or URLs invented by the model.
- Simple greetings skip retrieval; sensitive customer queries are redacted before embedding.

