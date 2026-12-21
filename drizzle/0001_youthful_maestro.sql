ALTER TABLE "leads" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "idx_contacts_org_created" ON "contacts" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_leads_org_created" ON "leads" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_leads_org_archived" ON "leads" USING btree ("organization_id","archived_at");