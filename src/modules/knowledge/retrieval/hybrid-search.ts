import type {
  RankedRetrievalChunk,
  RetrievalCandidate,
} from "./retrieval.types";

const RRF_K = 60;

/**
 * Combines vector and lexical candidate lists using Reciprocal Rank Fusion (RRF),
 * deduplicating by chunkId and producing deterministic ordering.
 */
export function fuseHybridResults(
  vectorCandidates: readonly RetrievalCandidate[],
  lexicalCandidates: readonly RetrievalCandidate[],
  topK: number
): RankedRetrievalChunk[] {
  const fused = new Map<
    string,
    {
      candidate: RetrievalCandidate;
      rrfScore: number;
      hasVector: boolean;
      hasLexical: boolean;
    }
  >();

  vectorCandidates.forEach((candidate, idx) => {
    const rankScore = 1 / (RRF_K + idx + 1);
    const existing = fused.get(candidate.chunkId);
    if (existing) {
      existing.rrfScore += rankScore;
      existing.hasVector = true;
    } else {
      fused.set(candidate.chunkId, {
        candidate,
        rrfScore: rankScore,
        hasVector: true,
        hasLexical: false,
      });
    }
  });

  lexicalCandidates.forEach((candidate, idx) => {
    const rankScore = 1 / (RRF_K + idx + 1);
    const existing = fused.get(candidate.chunkId);
    if (existing) {
      existing.rrfScore += rankScore;
      existing.hasLexical = true;
    } else {
      fused.set(candidate.chunkId, {
        candidate,
        rrfScore: rankScore,
        hasVector: false,
        hasLexical: true,
      });
    }
  });

  const ranked: RankedRetrievalChunk[] = Array.from(fused.values())
    .sort((a, b) => {
      if (b.rrfScore !== a.rrfScore) {
        return b.rrfScore - a.rrfScore;
      }
      return a.candidate.chunkIndex - b.candidate.chunkIndex;
    })
    .slice(0, topK)
    .map(({ candidate, rrfScore, hasVector, hasLexical }) => ({
      ...candidate,
      score: rrfScore,
      matchSource:
        hasVector && hasLexical
          ? "hybrid"
          : hasVector
            ? "vector"
            : "lexical",
    }));

  return ranked;
}

