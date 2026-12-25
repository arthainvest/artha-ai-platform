import { getDb, type Database } from "@/db";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import {
  findKnowledgeDocumentById,
  type KnowledgeDocumentRecord,
  updateKnowledgeDocumentById,
} from "./knowledge.repository";
import {
  documentIdParamSchema,
  reasonActionSchema,
} from "./knowledge.schemas";
import type { SafeKnowledgeDocument } from "./knowledge.types";

export function toSafeKnowledgeDocument(
  row: KnowledgeDocumentRecord
): SafeKnowledgeDocument {
  return {
    id: row.id,
    organizationId: row.organizationId,
    title: row.title,
    description: row.description,
    documentType: row.documentType,
    sourceType: row.sourceType,
    sourceReference: row.sourceReference,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    version: row.version,
    contentHash: row.contentHash,
    processingStatus: row.processingStatus,
    processingErrorCode: row.processingErrorCode,
    processedAt: row.processedAt,
    approvalStatus: row.approvalStatus,
    approvedVersion: row.approvedVersion,
    approvedContentHash: row.approvedContentHash,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt,
    rejectionReason: row.rejectionReason,
    archivedAt: row.archivedAt,
    embeddingModel: row.embeddingModel,
    embeddingDimensions: row.embeddingDimensions,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Approves a successfully processed knowledge document version for RAG retrieval.
 * Requires knowledge:approve permission (enforced by route/authorization layer).
 */
export async function approveKnowledgeDocument(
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
  if (!existing || existing.archivedAt) {
    throw new NotFoundError("Knowledge document not found");
  }

  if (existing.processingStatus !== "completed" || !existing.contentHash) {
    throw new UnprocessableEntityError(
      "Document must be successfully processed before approval"
    );
  }

  const updated = await db.transaction(async (tx) => {
    const now = new Date();
    const row = await updateKnowledgeDocumentById(
      tx,
      organizationId,
      documentId,
      {
        approvalStatus: "approved",
        approvedVersion: existing.version,
        approvedContentHash: existing.contentHash,
        approvedBy: context.user.id,
        approvedAt: now,
        rejectionReason: null,
      }
    );

    if (!row) {
      throw new NotFoundError("Knowledge document not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "knowledge_document_approved",
      resourceType: "knowledge_document",
      resourceId: row.id,
      metadata: {
        approvedVersion: row.approvedVersion,
        contentHash: row.approvedContentHash,
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "knowledge.document_approved",
      aggregateType: "knowledge_document",
      aggregateId: row.id,
      payload: {
        documentId: row.id,
        approvedVersion: row.approvedVersion,
      },
      actorType: "user",
      actorUserId: context.user.id,
      origin: "api",
    });

    return row;
  });

  return toSafeKnowledgeDocument(updated);
}

export async function rejectKnowledgeDocument(
  context: AuthorizedRequestContext,
  rawDocumentId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeKnowledgeDocument> {
  const parsedId = documentIdParamSchema.safeParse(rawDocumentId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid document ID format");
  }

  const parsedInput = reasonActionSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    throw new ValidationError(
      parsedInput.error.issues.map((i) => i.message).join("; ")
    );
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

  const updated = await db.transaction(async (tx) => {
    const row = await updateKnowledgeDocumentById(
      tx,
      organizationId,
      documentId,
      {
        approvalStatus: "rejected",
        approvedVersion: null,
        approvedContentHash: null,
        approvedBy: null,
        approvedAt: null,
        rejectionReason: parsedInput.data.reason,
      }
    );

    if (!row) {
      throw new NotFoundError("Knowledge document not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "knowledge_document_rejected",
      resourceType: "knowledge_document",
      resourceId: row.id,
      metadata: {
        version: row.version,
        reason: parsedInput.data.reason,
      },
    });

    return row;
  });

  return toSafeKnowledgeDocument(updated);
}

export async function revokeKnowledgeApproval(
  context: AuthorizedRequestContext,
  rawDocumentId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeKnowledgeDocument> {
  const parsedId = documentIdParamSchema.safeParse(rawDocumentId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid document ID format");
  }

  const parsedInput = reasonActionSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    throw new ValidationError(
      parsedInput.error.issues.map((i) => i.message).join("; ")
    );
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

  if (existing.approvalStatus !== "approved") {
    throw new UnprocessableEntityError(
      "Only approved documents can have their approval revoked"
    );
  }

  const updated = await db.transaction(async (tx) => {
    const row = await updateKnowledgeDocumentById(
      tx,
      organizationId,
      documentId,
      {
        approvalStatus: "pending_review",
        approvedVersion: null,
        approvedContentHash: null,
        approvedBy: null,
        approvedAt: null,
        rejectionReason: parsedInput.data.reason,
      }
    );

    if (!row) {
      throw new NotFoundError("Knowledge document not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "knowledge_approval_revoked",
      resourceType: "knowledge_document",
      resourceId: row.id,
      metadata: {
        revokedVersion: existing.approvedVersion,
        reason: parsedInput.data.reason,
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "knowledge.approval_revoked",
      aggregateType: "knowledge_document",
      aggregateId: row.id,
      payload: {
        documentId: row.id,
        revokedVersion: existing.approvedVersion,
      },
      actorType: "user",
      actorUserId: context.user.id,
      origin: "api",
    });

    return row;
  });

  return toSafeKnowledgeDocument(updated);
}

