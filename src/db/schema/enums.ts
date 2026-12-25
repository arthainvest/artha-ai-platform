import { pgEnum } from "drizzle-orm/pg-core";

export const organizationStatusEnum = pgEnum("organization_status", [
  "active",
  "suspended",
  "archived",
]);

export const userStatusEnum = pgEnum("user_status", [
  "active",
  "invited",
  "disabled",
]);

export const membershipRoleEnum = pgEnum("membership_role", [
  "owner",
  "admin",
  "manager",
  "agent",
  "viewer",
]);

export const membershipStatusEnum = pgEnum("membership_status", [
  "active",
  "invited",
  "suspended",
]);

export const contactLifecycleStatusEnum = pgEnum("contact_lifecycle_status", [
  "prospect",
  "lead",
  "customer",
  "inactive",
  "archived",
]);

export const leadStatusEnum = pgEnum("lead_status", [
  "new",
  "contacted",
  "qualified",
  "follow_up",
  "converted",
  "lost",
]);

export const priorityEnum = pgEnum("priority_level", [
  "low",
  "medium",
  "high",
  "urgent",
]);

export const dataProvenanceEnum = pgEnum("data_provenance", [
  "unverified",
  "ai_extracted",
  "customer_stated",
  "advisor_verified",
]);

export const productCategoryStatusEnum = pgEnum("product_category_status", [
  "active",
  "archived",
]);

export const financialProductTypeEnum = pgEnum("financial_product_type", [
  "mutual_funds",
  "insurance",
  "fixed_income",
  "business_investment",
  "other",
]);

export const financialProductStatusEnum = pgEnum("financial_product_status", [
  "draft",
  "active",
  "deprecated",
  "archived",
]);

export const channelTypeEnum = pgEnum("channel_type", [
  "website",
  "whatsapp",
  "instagram",
  "messenger",
  "email",
  "other",
]);

export const conversationStatusEnum = pgEnum("conversation_status", [
  "open",
  "waiting_customer",
  "waiting_advisor",
  "resolved",
  "closed",
]);

export const messageSenderTypeEnum = pgEnum("message_sender_type", [
  "contact",
  "ai_agent",
  "user",
  "system",
]);

export const messageContentTypeEnum = pgEnum("message_content_type", [
  "text",
  "markdown",
  "structured",
  "attachment",
  "system_event",
]);

export const aiAgentStatusEnum = pgEnum("ai_agent_status", [
  "draft",
  "active",
  "paused",
  "archived",
]);

export const documentProcessingStatusEnum = pgEnum(
  "document_processing_status",
  ["pending", "processing", "completed", "failed"]
);

export const documentApprovalStatusEnum = pgEnum("document_approval_status", [
  "pending_review",
  "approved",
  "rejected",
  "archived",
]);

export const automationRuleStatusEnum = pgEnum("automation_rule_status", [
  "draft",
  "active",
  "paused",
  "archived",
]);

export const automationRunStatusEnum = pgEnum("automation_run_status", [
  "pending",
  "running",
  "succeeded",
  "skipped",
  "retry_scheduled",
  "failed",
  "cancelled",
]);

export const domainEventStatusEnum = pgEnum("domain_event_status", [
  "pending",
  "processing",
  "processed",
  "retry_scheduled",
  "failed",
  "dead_letter",
]);

export const automationActionRunStatusEnum = pgEnum(
  "automation_action_run_status",
  ["pending", "running", "succeeded", "failed", "skipped"]
);

export const taskStatusEnum = pgEnum("task_status", [
  "pending",
  "in_progress",
  "completed",
  "cancelled",
]);

export const consentTypeEnum = pgEnum("consent_type", [
  "service_communication",
  "marketing_communication",
  "whatsapp_communication",
  "email_communication",
]);

export const consentStatusEnum = pgEnum("consent_status", [
  "granted",
  "withdrawn",
  "pending",
]);

