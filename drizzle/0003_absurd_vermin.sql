CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
DROP INDEX "uq_knowledge_chunks_doc_index";--> statement-breakpoint
DROP INDEX "idx_knowledge_chunks_org_doc";--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD COLUMN "document_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD COLUMN "content_hash" text NOT NULL;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD COLUMN "token_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD COLUMN "page_number" integer;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD COLUMN "section_heading" text;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD COLUMN "embedding_provider" text;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD COLUMN "embedding_model" text;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD COLUMN "embedding" vector(1536);--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "file_size" integer;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "content_hash" text;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "processing_error_code" text;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "processed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "approved_version" integer;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "approved_content_hash" text;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "rejection_reason" text;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "embedding_model" text;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD COLUMN "embedding_dimensions" integer;--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD CONSTRAINT "knowledge_documents_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_knowledge_chunks_doc_ver_index" ON "knowledge_chunks" USING btree ("document_id","document_version","chunk_index");--> statement-breakpoint
CREATE INDEX "idx_knowledge_chunks_org_doc_ver" ON "knowledge_chunks" USING btree ("organization_id","document_id","document_version");--> statement-breakpoint
CREATE INDEX "idx_knowledge_chunks_content_fts" ON "knowledge_chunks" USING gin (to_tsvector('english', "content"));--> statement-breakpoint
CREATE INDEX "idx_knowledge_documents_org_archived" ON "knowledge_documents" USING btree ("organization_id","archived_at");--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "chk_knowledge_chunks_version_positive" CHECK ("knowledge_chunks"."document_version" >= 1);--> statement-breakpoint
ALTER TABLE "knowledge_documents" ADD CONSTRAINT "chk_knowledge_documents_version_positive" CHECK ("knowledge_documents"."version" >= 1);