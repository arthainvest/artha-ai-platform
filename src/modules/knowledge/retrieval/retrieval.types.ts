import type { KnowledgeCitation } from "../knowledge.types";

export interface RetrievalCandidate {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  documentVersion: number;
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
  sectionHeading: string | null;
  sourceReference: string | null;
  score: number;
}

export interface RankedRetrievalChunk extends RetrievalCandidate {
  matchSource: "vector" | "lexical" | "hybrid";
}

export interface RetrievalResult {
  chunks: RankedRetrievalChunk[];
  citations: KnowledgeCitation[];
  mode: "hybrid" | "lexical_only";
  sufficientKnowledge: boolean;
}

