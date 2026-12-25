export interface ChunkingOptions {
  documentId: string;
  documentVersion: number;
  maxChunkChars: number;
  overlapChars: number;
  maxChunks: number;
}

export interface DocumentChunkDraft {
  documentId: string;
  documentVersion: number;
  chunkIndex: number;
  content: string;
  contentHash: string;
  /** Conservative character-based estimate (~4 chars/token), not an exact tokenizer count. */
  estimatedTokenCount: number;
  pageNumber: number | null;
  sectionHeading: string | null;
}

