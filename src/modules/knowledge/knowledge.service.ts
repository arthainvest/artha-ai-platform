import { getDb, type Database } from "@/db";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { hasPermission } from "@/modules/authorization/roles";
import { toSafeKnowledgeDocument } from "./knowledge.approval";
import {
  findKnowledgeDocumentById,
  insertKnowledgeDocument,
  type KnowledgeChunkRecord,
  listDocumentChunksPaginated,
  listKnowledgeDocumentsPaginated,
  updateKnowledgeDocumentById,
} from "./knowledge.repository";
import {
  createKnowledgeDocumentSchema,
  documentIdParamSchema,
  knowledgeSearchRequestSchema,
  listDocumentChunksQuerySchema,
  listKnowledgeDocumentsQuerySchema,
  updateKnowledgeDocumentSchema,
} from "./knowledge.schemas";
import type {
  SafeKnowledgeChunk,
  SafeKnowledgeDocument,
} from "./knowledge.types";
import {
  retrieveApprovedKnowledge,
  type RetrievalDeps,
} from "./retrieval/retrieval.service";
import type { RetrievalResult } from "./retrieval/retrieval.types";

export function toSafeKnowledgeChunk(
  row: KnowledgeChunkRecord
): SafeKnowledgeChunk {
  return {
    id: row.id,
    organizationId: row.organizationId,
    documentId: row.documentId,
    documentVersion: row.documentVersion,
    chunkIndex: row.chunkIndex,
    content: row.content,
    contentHash: row.contentHash,
    tokenCount: row.tokenCount,
    pageNumber: row.pageNumber,
    sectionHeading: row.sectionHeading,
    embeddingModel: row.embeddingModel,
    hasEmbedding: row.embedding !== null,
    metadata: row.metadata,
    createdAt: row.createdAt,
  };
}

function formatZodIssues(
  issues: { path: PropertyKey[]; message: string }[]
): string {
  return issues
    .map((i) =>
      i.path.length > 0
        ? `${i.path.map(String).join(".")}: ${i.message}`
        : i.message
    )
    .join("; ");
}

export async function createKnowledgeDocument(
  context: AuthorizedRequestContext,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeKnowledgeDocument> {
  const parsed = createKnowledgeDocumentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const organizationId = context.organization.id;
  const input = parsed.data;

  const created = await db.transaction(async (tx) => {
    const now = new Date();
    const row = await insertKnowledgeDocument(tx, {
      organizationId,
      title: input.title,
      description: input.description ?? null,
      documentType: input.documentType,
      sourceType: input.sourceType,
      sourceReference: input.sourceReference ?? null,
      processingStatus: "pending",
      approvalStatus: "pending_review",
      uploadedBy: context.user.id,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "knowledge_document_created",
      resourceType: "knowledge_document",
      resourceId: row.id,
      metadata: {
        documentType: row.documentType,
        sourceType: row.sourceType,
      },
    });

    return row;
  });

  return toSafeKnowledgeDocument(created);
}

export async function listKnowledgeDocuments(
  context: AuthorizedRequestContext,
  rawQuery: Record<string, unknown>,
  db: Database = getDb()
): Promise<PaginatedResult<SafeKnowledgeDocument>> {
  const parsed = listKnowledgeDocumentsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const allowUnapproved = hasPermission(context.role, "knowledge:manage");
  const query = parsed.data;
  const { rows, total } = await listKnowledgeDocumentsPaginated(
    db,
    context.organization.id,
    query,
    allowUnapproved
  );

  return {
    data: rows.map(toSafeKnowledgeDocument),
    pagination: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getKnowledgeDocumentById(
  context: AuthorizedRequestContext,
  rawDocumentId: string,
  db: Database = getDb()
): Promise<SafeKnowledgeDocument> {
  const parsedId = documentIdParamSchema.safeParse(rawDocumentId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid document ID format");
  }

  const doc = await findKnowledgeDocumentById(
    db,
    context.organization.id,
    parsedId.data
  );
  if (!doc) {
    throw new NotFoundError("Knowledge document not found");
  }

  const canManage = hasPermission(context.role, "knowledge:manage");
  if (
    !canManage &&
    (doc.archivedAt !== null ||
      doc.approvalStatus !== "approved" ||
      doc.processingStatus !== "completed")
  ) {
    throw new NotFoundError("Knowledge document not found");
  }

  return toSafeKnowledgeDocument(doc);
}

export async function updateKnowledgeDocument(
  context: AuthorizedRequestContext,
  rawDocumentId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeKnowledgeDocument> {
  const parsedId = documentIdParamSchema.safeParse(rawDocumentId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid document ID format");
  }

  const parsed = updateKnowledgeDocumentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const organizationId = context.organization.id;
  const documentId = parsedId.data;
  const existing = await findKnowledgeDocumentById(
    db,
    organizationId,
    documentId
  );
  if (!existing || existing.archivedAt) {
    throw new NotFoundError("Knowledge document not found");
  }

  const input = parsed.data;
  const updated = await db.transaction(async (tx) => {
    const row = await updateKnowledgeDocumentById(
      tx,
      organizationId,
      documentId,
      {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined
          ? { description: input.description ?? null }
          : {}),
        ...(input.documentType !== undefined
          ? { documentType: input.documentType }
          : {}),
        ...(input.sourceReference !== undefined
          ? { sourceReference: input.sourceReference ?? null }
          : {}),
      }
    );

    if (!row) {
      throw new NotFoundError("Knowledge document not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "knowledge_document_updated",
      resourceType: "knowledge_document",
      resourceId: row.id,
      metadata: { updatedFields: Object.keys(input) },
    });

    return row;
  });

  return toSafeKnowledgeDocument(updated);
}

export async function archiveKnowledgeDocument(
  context: AuthorizedRequestContext,
  rawDocumentId: string,
  db: Database = getDb()
): Promise<SafeKnowledgeDocument> {
  const parsedId = documentIdParamSchema.safeParse(rawDocumentId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid document ID format");
  }

  const organizationId = context.organization.id;
  const documentId = parsedId.data;
  const existing = await findKnowledgeDocumentById(
    db,
    organizationId,
    documentId
  );
  if (!existing) {
    throw new NotFoundError("Knowledge document not found");
  }

  if (existing.archivedAt) {
    return toSafeKnowledgeDocument(existing);
  }

  const archived = await db.transaction(async (tx) => {
    const row = await updateKnowledgeDocumentById(
      tx,
      organizationId,
      documentId,
      {
        archivedAt: new Date(),
        approvalStatus: "archived",
      }
    );

    if (!row) {
      throw new NotFoundError("Knowledge document not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "knowledge_document_archived",
      resourceType: "knowledge_document",
      resourceId: row.id,
      metadata: { previousApprovalStatus: existing.approvalStatus },
    });

    return row;
  });

  return toSafeKnowledgeDocument(archived);
}

export async function listKnowledgeDocumentChunks(
  context: AuthorizedRequestContext,
  rawDocumentId: string,
  rawQuery: Record<string, unknown>,
  db: Database = getDb()
): Promise<PaginatedResult<SafeKnowledgeChunk>> {
  const parsedId = documentIdParamSchema.safeParse(rawDocumentId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid document ID format");
  }

  const parsedQuery = listDocumentChunksQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    throw new ValidationError(formatZodIssues(parsedQuery.error.issues));
  }

  const doc = await findKnowledgeDocumentById(
    db,
    context.organization.id,
    parsedId.data
  );
  if (!doc) {
    throw new NotFoundError("Knowledge document not found");
  }

  const canManage = hasPermission(context.role, "knowledge:manage");
  if (
    !canManage &&
    (doc.archivedAt !== null ||
      doc.approvalStatus !== "approved" ||
      doc.processingStatus !== "completed")
  ) {
    throw new NotFoundError("Knowledge document not found");
  }

  const targetVersion = canManage
    ? doc.version
    : (doc.approvedVersion ?? doc.version);

  const { rows, total } = await listDocumentChunksPaginated(
    db,
    context.organization.id,
    doc.id,
    targetVersion,
    parsedQuery.data
  );

  return {
    data: rows.map(toSafeKnowledgeChunk),
    pagination: buildPaginationMeta(
      parsedQuery.data.page,
      parsedQuery.data.limit,
      total
    ),
  };
}

export async function searchOrganizationKnowledge(
  context: AuthorizedRequestContext,
  rawInput: unknown,
  deps: RetrievalDeps = {}
): Promise<RetrievalResult> {
  const parsed = knowledgeSearchRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  return retrieveApprovedKnowledge(
    context.organization.id,
    parsed.data.query,
    { topK: parsed.data.topK },
    deps
  );
}

