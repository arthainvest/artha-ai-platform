export type DocumentProcessingStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export type DocumentApprovalStatus =
  | "pending_review"
  | "approved"
  | "rejected"
  | "archived";

export interface SafeKnowledgeDocument {
  id: string;
  organizationId: string;
  title: string;
  description: string | null;
  documentType: string;
  sourceType: string;
  sourceReference: string | null;
  mimeType: string | null;
  fileSize: number | null;
  version: number;
  contentHash: string | null;
  processingStatus: DocumentProcessingStatus;
  processingErrorCode: string | null;
  processedAt: Date | null;
  approvalStatus: DocumentApprovalStatus;
  approvedVersion: number | null;
  approvedContentHash: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  rejectionReason: string | null;
  archivedAt: Date | null;
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  uploadedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafeKnowledgeChunk {
  id: string;
  organizationId: string;
  documentId: string;
  documentVersion: number;
  chunkIndex: number;
  content: string;
  contentHash: string;
  tokenCount: number;
  pageNumber: number | null;
  sectionHeading: string | null;
  embeddingModel: string | null;
  hasEmbedding: boolean;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface KnowledgeCitation {
  sourceId: string;
  documentId: string;
  documentTitle: string;
  documentVersion: number;
  chunkId: string;
  chunkIndex: number;
  pageNumber: number | null;
  sectionHeading: string | null;
  sourceReference: string | null;
}

