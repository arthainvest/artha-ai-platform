import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  isNull,
  ne,
  or,
  type SQL,
} from "drizzle-orm";
import type { Database } from "@/db";
import { knowledgeChunks, knowledgeDocuments } from "@/db/schema";
import type { DbExecutor } from "@/modules/audit/audit.service";
import type {
  ListDocumentChunksQuery,
  ListKnowledgeDocumentsQuery,
} from "./knowledge.schemas";

export type KnowledgeDocumentRecord = typeof knowledgeDocuments.$inferSelect;
export type KnowledgeChunkRecord = typeof knowledgeChunks.$inferSelect;

export async function findKnowledgeDocumentById(
  executor: DbExecutor,
  organizationId: string,
  documentId: string
): Promise<KnowledgeDocumentRecord | null> {
  const rows = await executor
    .select()
    .from(knowledgeDocuments)
    .where(
      and(
        eq(knowledgeDocuments.organizationId, organizationId),
        eq(knowledgeDocuments.id, documentId)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function insertKnowledgeDocument(
  executor: DbExecutor,
  values: typeof knowledgeDocuments.$inferInsert
): Promise<KnowledgeDocumentRecord> {
  const rows = await executor
    .insert(knowledgeDocuments)
    .values(values)
    .returning();
  const row = rows[0];
  if (!row) {
    throw new Error("Failed to insert knowledge document");
  }
  return row;
}

export async function updateKnowledgeDocumentById(
  executor: DbExecutor,
  organizationId: string,
  documentId: string,
  patch: Partial<typeof knowledgeDocuments.$inferInsert>
): Promise<KnowledgeDocumentRecord | null> {
  const rows = await executor
    .update(knowledgeDocuments)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(knowledgeDocuments.organizationId, organizationId),
        eq(knowledgeDocuments.id, documentId)
      )
    )
    .returning();

  return rows[0] ?? null;
}

/**
 * Atomically claims a document for processing, preventing concurrent runs.
 */
export async function claimDocumentForProcessing(
  db: Database,
  organizationId: string,
  documentId: string
): Promise<KnowledgeDocumentRecord | null> {
  const rows = await db
    .update(knowledgeDocuments)
    .set({
      processingStatus: "processing",
      processingErrorCode: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(knowledgeDocuments.organizationId, organizationId),
        eq(knowledgeDocuments.id, documentId),
        isNull(knowledgeDocuments.archivedAt),
        ne(knowledgeDocuments.processingStatus, "processing")
      )
    )
    .returning();

  return rows[0] ?? null;
}

export async function listKnowledgeDocumentsPaginated(
  db: Database,
  organizationId: string,
  query: ListKnowledgeDocumentsQuery,
  allowUnapproved: boolean
): Promise<{ rows: KnowledgeDocumentRecord[]; total: number }> {
  const conditions: SQL[] = [
    eq(knowledgeDocuments.organizationId, organizationId),
  ];

  if (!query.includeArchived) {
    conditions.push(isNull(knowledgeDocuments.archivedAt));
  }

  if (!allowUnapproved) {
    conditions.push(eq(knowledgeDocuments.approvalStatus, "approved"));
    conditions.push(eq(knowledgeDocuments.processingStatus, "completed"));
  } else {
    if (query.approvalStatus) {
      conditions.push(
        eq(knowledgeDocuments.approvalStatus, query.approvalStatus)
      );
    }
    if (query.processingStatus) {
      conditions.push(
        eq(knowledgeDocuments.processingStatus, query.processingStatus)
      );
    }
  }

  if (query.documentType) {
    conditions.push(eq(knowledgeDocuments.documentType, query.documentType));
  }

  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(
      or(
        ilike(knowledgeDocuments.title, pattern),
        ilike(knowledgeDocuments.description, pattern)
      )!
    );
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [countResult, rows] = await Promise.all([
    db.select({ total: count() }).from(knowledgeDocuments).where(whereClause),
    db
      .select()
      .from(knowledgeDocuments)
      .where(whereClause)
      .orderBy(desc(knowledgeDocuments.createdAt), desc(knowledgeDocuments.id))
      .limit(query.limit)
      .offset(offset),
  ]);

  return {
    rows,
    total: Number(countResult[0]?.total ?? 0),
  };
}

export async function replaceChunksForDocumentVersion(
  executor: DbExecutor,
  organizationId: string,
  documentId: string,
  documentVersion: number,
  chunks: Array<typeof knowledgeChunks.$inferInsert>
): Promise<void> {
  await executor
    .delete(knowledgeChunks)
    .where(
      and(
        eq(knowledgeChunks.organizationId, organizationId),
        eq(knowledgeChunks.documentId, documentId),
        eq(knowledgeChunks.documentVersion, documentVersion)
      )
    );

  if (chunks.length > 0) {
    await executor.insert(knowledgeChunks).values(chunks);
  }
}

export async function listDocumentChunksPaginated(
  db: Database,
  organizationId: string,
  documentId: string,
  documentVersion: number,
  query: ListDocumentChunksQuery
): Promise<{ rows: KnowledgeChunkRecord[]; total: number }> {
  const whereClause = and(
    eq(knowledgeChunks.organizationId, organizationId),
    eq(knowledgeChunks.documentId, documentId),
    eq(knowledgeChunks.documentVersion, documentVersion)
  );
  const offset = (query.page - 1) * query.limit;

  const [countResult, rows] = await Promise.all([
    db.select({ total: count() }).from(knowledgeChunks).where(whereClause),
    db
      .select()
      .from(knowledgeChunks)
      .where(whereClause)
      .orderBy(asc(knowledgeChunks.chunkIndex))
      .limit(query.limit)
      .offset(offset),
  ]);

  return {
    rows,
    total: Number(countResult[0]?.total ?? 0),
  };
}

