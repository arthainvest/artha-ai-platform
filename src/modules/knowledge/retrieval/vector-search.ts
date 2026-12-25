import { and, cosineDistance, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { knowledgeChunks, knowledgeDocuments } from "@/db/schema";
import type { RetrievalCandidate } from "./retrieval.types";

/**
 * Performs tenant-isolated, approval-enforced semantic vector search using pgvector.
 */
export async function searchVectorChunks(
  db: Database,
  params: {
    organizationId: string;
    queryEmbedding: number[];
    embeddingModel: string;
    limit: number;
  }
): Promise<RetrievalCandidate[]> {
  const distance = cosineDistance(
    knowledgeChunks.embedding,
    params.queryEmbedding
  );
  const similarity = sql<number>`1 - (${distance})`;

  const rows = await db
    .select({
      chunkId: knowledgeChunks.id,
      documentId: knowledgeDocuments.id,
      documentTitle: knowledgeDocuments.title,
      documentVersion: knowledgeChunks.documentVersion,
      chunkIndex: knowledgeChunks.chunkIndex,
      content: knowledgeChunks.content,
      pageNumber: knowledgeChunks.pageNumber,
      sectionHeading: knowledgeChunks.sectionHeading,
      sourceReference: knowledgeDocuments.sourceReference,
      score: similarity,
    })
    .from(knowledgeChunks)
    .innerJoin(
      knowledgeDocuments,
      and(
        eq(knowledgeChunks.organizationId, knowledgeDocuments.organizationId),
        eq(knowledgeChunks.documentId, knowledgeDocuments.id)
      )
    )
    .where(
      and(
        eq(knowledgeDocuments.organizationId, params.organizationId),
        isNull(knowledgeDocuments.archivedAt),
        eq(knowledgeDocuments.processingStatus, "completed"),
        eq(knowledgeDocuments.approvalStatus, "approved"),
        eq(
          knowledgeChunks.documentVersion,
          knowledgeDocuments.approvedVersion
        ),
        eq(knowledgeChunks.embeddingModel, params.embeddingModel),
        isNotNull(knowledgeChunks.embedding)
      )
    )
    .orderBy(distance)
    .limit(params.limit);

  return rows.map((r) => ({
    ...r,
    score: Number(r.score),
  }));
}

