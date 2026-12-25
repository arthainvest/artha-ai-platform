import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import {
  documentApprovalStatusEnum,
  documentProcessingStatusEnum,
} from "./enums";
import { organizations } from "./organizations";
import { users } from "./users";

export const knowledgeDocuments = pgTable(
  "knowledge_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    documentType: text("document_type").notNull(),
    sourceType: text("source_type").notNull(),
    sourceReference: text("source_reference"),
    storagePath: text("storage_path"),
    mimeType: text("mime_type"),
    fileSize: integer("file_size"),
    version: integer("version").notNull().default(1),
    contentHash: text("content_hash"),
    processingStatus: documentProcessingStatusEnum("processing_status")
      .notNull()
      .default("pending"),
    processingErrorCode: text("processing_error_code"),
    processedAt: timestamp("processed_at", {
      withTimezone: true,
      mode: "date",
    }),
    approvalStatus: documentApprovalStatusEnum("approval_status")
      .notNull()
      .default("pending_review"),
    approvedVersion: integer("approved_version"),
    approvedContentHash: text("approved_content_hash"),
    approvedBy: uuid("approved_by").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", {
      withTimezone: true,
      mode: "date",
    }),
    rejectionReason: text("rejection_reason"),
    archivedAt: timestamp("archived_at", {
      withTimezone: true,
      mode: "date",
    }),
    embeddingModel: text("embedding_model"),
    embeddingDimensions: integer("embedding_dimensions"),
    uploadedBy: uuid("uploaded_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_knowledge_documents_org_id").on(table.organizationId, table.id),
    check("chk_knowledge_documents_version_positive", sql`${table.version} >= 1`),
    index("idx_knowledge_documents_org_approval").on(
      table.organizationId,
      table.approvalStatus,
      table.processingStatus
    ),
    index("idx_knowledge_documents_org_archived").on(
      table.organizationId,
      table.archivedAt
    ),
  ]
);

export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull(),
    documentVersion: integer("document_version").notNull().default(1),
    chunkIndex: integer("chunk_index").notNull(),
    content: text("content").notNull(),
    contentHash: text("content_hash").notNull(),
    tokenCount: integer("token_count").notNull().default(0),
    pageNumber: integer("page_number"),
    sectionHeading: text("section_heading"),
    embeddingProvider: text("embedding_provider"),
    embeddingModel: text("embedding_model"),
    embedding: vector("embedding", { dimensions: 1536 }),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId, table.documentId],
      foreignColumns: [
        knowledgeDocuments.organizationId,
        knowledgeDocuments.id,
      ],
      name: "fk_knowledge_chunks_org_document",
    }).onDelete("cascade"),
    check(
      "chk_knowledge_chunks_index_non_negative",
      sql`${table.chunkIndex} >= 0`
    ),
    check(
      "chk_knowledge_chunks_version_positive",
      sql`${table.documentVersion} >= 1`
    ),
    uniqueIndex("uq_knowledge_chunks_doc_ver_index").on(
      table.documentId,
      table.documentVersion,
      table.chunkIndex
    ),
    index("idx_knowledge_chunks_org_doc_ver").on(
      table.organizationId,
      table.documentId,
      table.documentVersion
    ),
    index("idx_knowledge_chunks_content_fts").using(
      "gin",
      sql`to_tsvector('english', ${table.content})`
    ),
  ]
);
