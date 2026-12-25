# Artha AI — Embeddings (`src/modules/knowledge/embeddings/`)

## Provider Abstraction & OpenAI Integration

- `EmbeddingProvider` (`embedding-provider.interface.ts`) decouples chunking and retrieval from the embedding vendor.
- `OpenAiEmbeddingProvider` (`openai-embedding.provider.ts`) calls `https://api.openai.com/v1/embeddings` via server-side `OPENAI_API_KEY` (never exposed to browser code or logged).
- **Default Model & Dimensions:** `text-embedding-3-small` with `1536` dimensions (`EMBEDDING_DIMENSIONS=1536`), matching `knowledge_chunks.embedding` (`vector(1536)`).
- **Safety & Batching:** Batches up to `EMBEDDING_BATCH_SIZE` (32), enforces `EMBEDDING_TIMEOUT_MS` (20,000 ms), retries transient `408`/`429`/`5xx` errors up to 2 times, and validates exact vector length and `Number.isFinite` values.
- **Reindexing:** Changing `EMBEDDING_MODEL` or `EMBEDDING_DIMENSIONS` requires a deliberate migration/reprocessing pass; vector queries filter by `embedding_model` to prevent comparing incompatible embedding spaces.

