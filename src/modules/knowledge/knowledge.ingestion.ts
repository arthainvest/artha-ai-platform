import path from "node:path";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { chunkParsedDocument, sha256Hex } from "./chunking/chunker";
import type { EmbeddingProvider } from "./embeddings/embedding-provider.interface";
import { getEmbeddingProvider } from "./embeddings/embedding-provider.registry";
import { toSafeKnowledgeDocument } from "./knowledge.approval";
import {
  DocumentParsingError,
  EmbeddingProviderError,
  UnsupportedDocumentError,
} from "./knowledge.errors";
import {
  claimDocumentForProcessing,
  findKnowledgeDocumentById,
  replaceChunksForDocumentVersion,
  updateKnowledgeDocumentById,
} from "./knowledge.repository";
import {
  documentIdParamSchema,
  ingestManualTextSchema,
} from "./knowledge.schemas";
import type { SafeKnowledgeDocument } from "./knowledge.types";
import { markdownDocumentParser } from "./parsers/markdown.parser";
import type { DocumentParser } from "./parsers/parser.interface";
import { pdfDocumentParser } from "./parsers/pdf.parser";
import { textDocumentParser } from "./parsers/text.parser";
import type { DocumentStorage } from "./storage/document-storage.interface";
import { localDocumentStorage } from "./storage/local-document-storage";

const ALLOWED_MIME_TYPES = new Map<
  string,
  { ext: string; parser: DocumentParser }
>([
  ["application/pdf", { ext: "pdf", parser: pdfDocumentParser }],
  ["text/plain", { ext: "txt", parser: textDocumentParser }],
  ["text/markdown", { ext: "md", parser: markdownDocumentParser }],
  ["text/x-markdown", { ext: "md", parser: markdownDocumentParser }],
]);

const ALLOWED_EXTENSIONS = new Set(["pdf", "txt", "md", "markdown"]);

export function validateUploadPayload(params: {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  maxBytes: number;
}): { mimeType: string; extension: string } {
  if (params.buffer.length === 0) {
    throw new ValidationError("Uploaded file is empty");
  }
  if (params.buffer.length > params.maxBytes) {
    throw new ValidationError(
      `Uploaded file exceeds maximum allowed size of ${params.maxBytes} bytes`
    );
  }

  const ext = path.extname(params.filename).replace(/^\./, "").toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new UnsupportedDocumentError(
      `Unsupported file extension ".${ext || "unknown"}"`
    );
  }

  const normalizedMime = params.mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new UnsupportedDocumentError(
      `Unsupported MIME type "${normalizedMime || "unknown"}"`
    );
  }

  if (normalizedMime === "application/pdf") {
    if (
      params.buffer.length < 5 ||
      !params.buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))
    ) {
      throw new UnsupportedDocumentError(
        "File signature does not match PDF format"
      );
    }
  } else if (params.buffer.includes(0)) {
    throw new UnsupportedDocumentError(
      "Text/Markdown file contains binary null bytes"
    );
  }

  const expectedExt = ALLOWED_MIME_TYPES.get(normalizedMime)!.ext;
  return { mimeType: normalizedMime, extension: expectedExt };
}

export async function uploadKnowledgeFile(
  context: AuthorizedRequestContext,
  rawDocumentId: string,
  file: { filename: string; mimeType: string; buffer: Buffer },
  deps: { db?: Database; storage?: DocumentStorage } = {}
): Promise<SafeKnowledgeDocument> {
  const parsedId = documentIdParamSchema.safeParse(rawDocumentId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid document ID format");
  }

  const db = deps.db ?? getDb();
  const storage = deps.storage ?? localDocumentStorage;
  const env = getEnv();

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
  if (existing.processingStatus === "processing") {
    throw new ConflictError(
      "Cannot upload new content while document is processing"
    );
  }

  const { mimeType, extension } = validateUploadPayload({
    filename: file.filename,
    mimeType: file.mimeType,
    buffer: file.buffer,
    maxBytes: env.KNOWLEDGE_MAX_UPLOAD_BYTES,
  });

  const newHash = sha256Hex(file.buffer);
  const contentChanged =
    existing.contentHash !== null && existing.contentHash !== newHash;
  const nextVersion = contentChanged ? existing.version + 1 : existing.version;

  const storageKey = await storage.save({
    organizationId,
    documentId,
    version: nextVersion,
    extension,
    content: file.buffer,
  });

  try {
    const updated = await db.transaction(async (tx) => {
      const row = await updateKnowledgeDocumentById(
        tx,
        organizationId,
        documentId,
        {
          storagePath: storageKey,
          mimeType,
          fileSize: file.buffer.length,
          version: nextVersion,
          contentHash: newHash,
          processingStatus: "pending",
          processingErrorCode: null,
          ...(contentChanged
            ? {
                approvalStatus: "pending_review" as const,
                approvedVersion: null,
                approvedContentHash: null,
                approvedBy: null,
                approvedAt: null,
              }
            : {}),
        }
      );

      if (!row) {
        throw new NotFoundError("Knowledge document not found");
      }

      await recordAuditLog(tx, {
        organizationId,
        actorUserId: context.user.id,
        action: "knowledge_document_uploaded",
        resourceType: "knowledge_document",
        resourceId: row.id,
        metadata: {
          mimeType,
          fileSize: file.buffer.length,
          version: row.version,
          contentHash: newHash,
        },
      });

      return row;
    });

    return toSafeKnowledgeDocument(updated);
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
}

export async function ingestManualTextDocument(
  context: AuthorizedRequestContext,
  rawDocumentId: string,
  rawInput: unknown,
  deps: { db?: Database; storage?: DocumentStorage } = {}
): Promise<SafeKnowledgeDocument> {
  const parsed = ingestManualTextSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const buffer = Buffer.from(parsed.data.content, "utf8");
  const filename =
    parsed.data.mimeType === "text/markdown" ? "manual.md" : "manual.txt";

  return uploadKnowledgeFile(
    context,
    rawDocumentId,
    {
      filename,
      mimeType: parsed.data.mimeType,
      buffer,
    },
    deps
  );
}

function classifyProcessingErrorCode(error: unknown): string {
  if (error instanceof UnsupportedDocumentError) {
    return "UNSUPPORTED_DOCUMENT";
  }
  if (error instanceof DocumentParsingError) {
    return "DOCUMENT_PARSING_ERROR";
  }
  if (error instanceof EmbeddingProviderError) {
    return "EMBEDDING_PROVIDER_ERROR";
  }
  return "PROCESSING_FAILED";
}

export interface ProcessDocumentResult {
  document: SafeKnowledgeDocument;
  chunkCount: number;
  embeddingRequestCount: number;
  reusedUnchangedContent: boolean;
  warnings: string[];
}

export async function processKnowledgeDocument(
  context: AuthorizedRequestContext,
  rawDocumentId: string,
  deps: {
    db?: Database;
    storage?: DocumentStorage;
    embeddingProvider?: EmbeddingProvider;
  } = {}
): Promise<ProcessDocumentResult> {
  const parsedId = documentIdParamSchema.safeParse(rawDocumentId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid document ID format");
  }

  const db = deps.db ?? getDb();
  const storage = deps.storage ?? localDocumentStorage;
  const env = getEnv();
  const organizationId = context.organization.id;
  const documentId = parsedId.data;

  const preCheck = await findKnowledgeDocumentById(
    db,
    organizationId,
    documentId
  );
  if (!preCheck || preCheck.archivedAt) {
    throw new NotFoundError("Knowledge document not found");
  }
  if (!preCheck.storagePath || !preCheck.mimeType) {
    throw new ValidationError(
      "Document has no uploaded content to process"
    );
  }

  const claimed = await claimDocumentForProcessing(
    db,
    organizationId,
    documentId
  );
  if (!claimed) {
    throw new ConflictError("Document is already being processed");
  }

  await recordAuditLog(db, {
    organizationId,
    actorUserId: context.user.id,
    action: "knowledge_processing_started",
    resourceType: "knowledge_document",
    resourceId: documentId,
    metadata: { version: claimed.version },
  });

  try {
    const parserEntry = ALLOWED_MIME_TYPES.get(claimed.mimeType!);
    if (!parserEntry) {
      throw new UnsupportedDocumentError(
        `Unsupported MIME type "${claimed.mimeType}"`
      );
    }

    const buffer = await storage.read(claimed.storagePath!);
    const parsed = await parserEntry.parser.parse(buffer, {
      maxExtractedChars: env.KNOWLEDGE_MAX_EXTRACTED_CHARS,
      maxPdfPages: env.KNOWLEDGE_MAX_PDF_PAGES,
    });

    const contentHash = sha256Hex(parsed.text);
    const provider = deps.embeddingProvider ?? getEmbeddingProvider();

    // Skip re-embedding if identical content was already completed for this model & version
    if (
      preCheck.processingStatus === "completed" &&
      preCheck.contentHash === contentHash &&
      preCheck.embeddingModel === provider.modelName &&
      preCheck.embeddingDimensions === provider.dimensions
    ) {
      const restored = await updateKnowledgeDocumentById(
        db,
        organizationId,
        documentId,
        {
          processingStatus: "completed",
          processingErrorCode: null,
        }
      );
      return {
        document: toSafeKnowledgeDocument(restored ?? claimed),
        chunkCount: 0,
        embeddingRequestCount: 0,
        reusedUnchangedContent: true,
        warnings: parsed.warnings,
      };
    }

    const chunkDrafts = chunkParsedDocument(parsed, {
      documentId,
      documentVersion: claimed.version,
      maxChunkChars: env.KNOWLEDGE_CHUNK_SIZE,
      overlapChars: env.KNOWLEDGE_CHUNK_OVERLAP,
      maxChunks: env.KNOWLEDGE_MAX_CHUNKS,
    });

    const embedResult = await provider.embedTexts(
      chunkDrafts.map((c) => c.content)
    );

    const chunkRows = chunkDrafts.map((draft, idx) => ({
      organizationId,
      documentId,
      documentVersion: draft.documentVersion,
      chunkIndex: draft.chunkIndex,
      content: draft.content,
      contentHash: draft.contentHash,
      tokenCount: draft.estimatedTokenCount,
      pageNumber: draft.pageNumber,
      sectionHeading: draft.sectionHeading,
      embeddingProvider: embedResult.provider,
      embeddingModel: embedResult.model,
      embedding: embedResult.embeddings[idx],
      metadata: {},
      createdAt: new Date(),
    }));

    const approvalStillValid =
      claimed.approvalStatus === "approved" &&
      claimed.approvedVersion === claimed.version &&
      claimed.approvedContentHash === contentHash;

    const completedDoc = await db.transaction(async (tx) => {
      await replaceChunksForDocumentVersion(
        tx,
        organizationId,
        documentId,
        claimed.version,
        chunkRows
      );

      const updated = await updateKnowledgeDocumentById(
        tx,
        organizationId,
        documentId,
        {
          contentHash,
          processingStatus: "completed",
          processingErrorCode: null,
          processedAt: new Date(),
          embeddingModel: embedResult.model,
          embeddingDimensions: embedResult.dimensions,
          ...(claimed.approvalStatus === "approved" && !approvalStillValid
            ? {
                approvalStatus: "pending_review" as const,
                approvedVersion: null,
                approvedContentHash: null,
                approvedBy: null,
                approvedAt: null,
              }
            : {}),
        }
      );

      if (!updated) {
        throw new NotFoundError("Knowledge document not found");
      }

      await recordAuditLog(tx, {
        organizationId,
        actorUserId: context.user.id,
        action:
          preCheck.processingStatus === "completed"
            ? "knowledge_document_reprocessed"
            : "knowledge_processing_completed",
        resourceType: "knowledge_document",
        resourceId: documentId,
        metadata: {
          version: updated.version,
          chunkCount: chunkRows.length,
          embeddingModel: embedResult.model,
          embeddingRequestCount: embedResult.requestCount,
        },
      });

      return updated;
    });

    return {
      document: toSafeKnowledgeDocument(completedDoc),
      chunkCount: chunkRows.length,
      embeddingRequestCount: embedResult.requestCount,
      reusedUnchangedContent: false,
      warnings: parsed.warnings,
    };
  } catch (error) {
    const errorCode = classifyProcessingErrorCode(error);
    await updateKnowledgeDocumentById(db, organizationId, documentId, {
      processingStatus: "failed",
      processingErrorCode: errorCode,
    });
    await recordAuditLog(db, {
      organizationId,
      actorUserId: context.user.id,
      action: "knowledge_processing_failed",
      resourceType: "knowledge_document",
      resourceId: documentId,
      metadata: {
        version: claimed.version,
        errorCode,
      },
    });
    throw error;
  }
}

