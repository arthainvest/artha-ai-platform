import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { knowledgeChunks, knowledgeDocuments } from "@/db/schema";
import type { RetrievalCandidate } from "./retrieval.types";

/**
 * Performs tenant-isolated, approval-enforced PostgreSQL full-text search
 * using the 'english' text search configuration.
 */
export async function searchLexicalChunks(
  db: Database,
  params: {
    organizationId: string;
    queryText: string;
    limit: number;
  }
): Promise<RetrievalCandidate[]> {
  const cleanQuery = params.queryText.trim().slice(0, 500);
  if (!cleanQuery) {
    return [];
  }

  const tsVector = sql`to_tsvector('english', ${knowledgeChunks.content})`;
  const tsQuery = sql`websearch_to_tsquery('english', ${cleanQuery})`;
  const rankExpr = sql<number>`ts_rank_cd(${tsVector}, ${tsQuery})`;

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
      score: rankExpr,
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
        sql`${tsVector} @@ ${tsQuery}`
      )
    )
    .orderBy(desc(rankExpr))
    .limit(params.limit);

  return rows.map((r) => ({
    ...r,
    score: Number(r.score),
  }));
}

