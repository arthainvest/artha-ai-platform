import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { redactSensitiveText } from "@/modules/ai/ai.safety";
import { ValidationError } from "@/modules/authorization/authorization.errors";
import type { EmbeddingProvider } from "../embeddings/embedding-provider.interface";
import { getEmbeddingProvider } from "../embeddings/embedding-provider.registry";
import type { KnowledgeCitation } from "../knowledge.types";
import { fuseHybridResults } from "./hybrid-search";
import { searchLexicalChunks } from "./lexical-search";
import type { RetrievalCandidate, RetrievalResult } from "./retrieval.types";
import { searchVectorChunks } from "./vector-search";

export interface RetrievalDeps {
  db?: Database;
  embeddingProvider?: EmbeddingProvider;
  vectorSearchFn?: typeof searchVectorChunks;
  lexicalSearchFn?: typeof searchLexicalChunks;
}

/**
 * Retrieves approved, non-archived, version-matched knowledge chunks for an
 * organization using hybrid RRF (with explicit lexical-only fallback when
 * embeddings are unavailable).
 */
export async function retrieveApprovedKnowledge(
  organizationId: string,
  rawQuery: string,
  options: { topK?: number; maxContextChars?: number } = {},
  deps: RetrievalDeps = {}
): Promise<RetrievalResult> {
  const cleanQuery = redactSensitiveText(rawQuery.trim()).sanitizedText;
  if (!cleanQuery) {
    throw new ValidationError("Search query is required");
  }
  if (cleanQuery.length > 1000) {
    throw new ValidationError("Search query must be at most 1000 characters");
  }

  const env = getEnv();
  const db = deps.db ?? getDb();
  const topK = Math.min(options.topK ?? env.RAG_TOP_K, 20);
  const maxContextChars = options.maxContextChars ?? env.RAG_MAX_CONTEXT_CHARS;
  const candidateLimit = Math.max(topK * 3, 20);

  const vectorSearch = deps.vectorSearchFn ?? searchVectorChunks;
  const lexicalSearch = deps.lexicalSearchFn ?? searchLexicalChunks;

  let vectorCandidates: RetrievalCandidate[] = [];
  let mode: "hybrid" | "lexical_only" = "hybrid";

  try {
    const provider = deps.embeddingProvider ?? getEmbeddingProvider();
    const embedResult = await provider.embedTexts([cleanQuery]);
    const queryVector = embedResult.embeddings[0];
    if (queryVector) {
      vectorCandidates = await vectorSearch(db, {
        organizationId,
        queryEmbedding: queryVector,
        embeddingModel: provider.modelName,
        limit: candidateLimit,
      });
    } else {
      mode = "lexical_only";
    }
  } catch {
    // Explicit lexical-only fallback when embedding provider is unavailable
    mode = "lexical_only";
  }

  const lexicalCandidates = await lexicalSearch(db, {
    organizationId,
    queryText: cleanQuery,
    limit: candidateLimit,
  });

  const fused = fuseHybridResults(vectorCandidates, lexicalCandidates, topK);

  const boundedChunks: typeof fused = [];
  const citations: KnowledgeCitation[] = [];
  let totalChars = 0;

  for (const chunk of fused) {
    if (
      boundedChunks.length > 0 &&
      totalChars + chunk.content.length > maxContextChars
    ) {
      break;
    }
    const sourceId = `SRC-${boundedChunks.length + 1}`;
    boundedChunks.push(chunk);
    citations.push({
      sourceId,
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      documentVersion: chunk.documentVersion,
      chunkId: chunk.chunkId,
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber,
      sectionHeading: chunk.sectionHeading,
      sourceReference: chunk.sourceReference,
    });
    totalChars += chunk.content.length;
  }

  return {
    chunks: boundedChunks,
    citations,
    mode,
    sufficientKnowledge: boundedChunks.length > 0,
  };
}

