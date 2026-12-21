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
    processingStatus: documentProcessingStatusEnum("processing_status")
      .notNull()
      .default("pending"),
    approvalStatus: documentApprovalStatusEnum("approval_status")
      .notNull()
      .default("pending_review"),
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
    index("idx_knowledge_documents_org_approval").on(
      table.organizationId,
      table.approvalStatus,
      table.processingStatus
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
    chunkIndex: integer("chunk_index").notNull(),
    content: text("content").notNull(),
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
    check("chk_knowledge_chunks_index_non_negative", sql`${table.chunkIndex} >= 0`),
    uniqueIndex("uq_knowledge_chunks_doc_index").on(
      table.documentId,
      table.chunkIndex
    ),
    index("idx_knowledge_chunks_org_doc").on(
      table.organizationId,
      table.documentId
    ),
  ]
);

