import type { Database } from "@/db";
import { auditLogs } from "@/db/schema";

export type DbExecutor =
  | Database
  | Parameters<Parameters<Database["transaction"]>[0]>[0];

export const AUDIT_ACTIONS = [
  "contact_created",
  "contact_updated",
  "contact_archived",
  "lead_created",
  "lead_updated",
  "lead_status_changed",
  "lead_assigned",
  "lead_archived",
  "activity_note_added",
  "conversation_created",
  "conversation_updated",
  "conversation_assigned",
  "conversation_reassigned",
  "conversation_closed",
  "conversation_reopened",
  "message_sent",
  "human_handoff",
  "ai_paused",
  "ai_resumed",
  "ai_processed",
  "ai_tool_proposed",
  "ai_tool_executed",
  "ai_escalated",
  "knowledge_document_created",
  "knowledge_document_uploaded",
  "knowledge_document_updated",
  "knowledge_processing_started",
  "knowledge_processing_completed",
  "knowledge_processing_failed",
  "knowledge_document_approved",
  "knowledge_document_rejected",
  "knowledge_approval_revoked",
  "knowledge_document_archived",
  "knowledge_document_reprocessed",
  "automation_rule_created",
  "automation_rule_updated",
  "automation_rule_activated",
  "automation_rule_paused",
  "automation_rule_archived",
  "automation_run_started",
  "automation_run_completed",
  "automation_run_failed",
  "automation_run_cancelled",
  "automation_run_retried",
  "automation_action_completed",
  "automation_action_failed",
  "task_created",
  "task_updated",
  "task_assigned",
  "task_reassigned",
  "task_rescheduled",
  "task_completed",
  "task_cancelled",
  "reminder_scheduled",
  "reminder_cancelled",
  "notification_created",
  "notification_delivery_failed",
  "notification_delivery_suppressed",
  "notification_preferences_updated",
  "consent_granted",
  "consent_withdrawn",
  "professional_created",
  "professional_updated",
  "professional_suspended",
  "professional_archived",
  "brand_passport_created",
  "brand_passport_draft_created",
  "brand_passport_draft_updated",
  "brand_passport_submitted",
  "brand_passport_approved",
  "brand_passport_rejected",
  "credential_created",
  "credential_submitted",
  "credential_evidence_uploaded",
  "credential_approved",
  "credential_rejected",
  "credential_revoked",
  "credential_archived",
  "disclosure_approved",
  "disclosure_rejected",
  "disclosure_withdrawn",
  "brand_fact_approved",
  "brand_fact_rejected",
  "brand_fact_withdrawn",
  "testimonial_approved",
  "testimonial_rejected",
  "testimonial_withdrawn",
  "brand_asset_uploaded",
  "brand_asset_approved",
  "brand_asset_revoked",
  "brand_asset_archived",
  "trust_page_created",
  "trust_page_updated",
  "trust_page_slug_changed",
  "trust_page_published",
  "trust_page_unpublished",
  "trust_page_archived",
  "content_created",
  "content_updated",
  "content_generated",
  "content_generation_failed",
  "content_generation_blocked",
  "content_regenerated",
  "content_archived",
  "content_template_created",
  "compliance_preflight_completed",
  "compliance_preflight_failed",
  "compliance_review_requested",
  "compliance_review_assigned",
  "compliance_warning_acknowledged",
  "compliance_changes_requested",
  "compliance_content_approved",
  "compliance_content_rejected",
  "compliance_approval_invalidated",
  "compliance_publication_authorized",
  "compliance_publication_revoked",
  "compliance_policy_updated",
  "enquiry_received",
  "enquiry_associated",
  "availability_updated",
  "appointment_type_created",
  "appointment_booked",
  "appointment_confirmed",
  "appointment_rescheduled",
  "appointment_cancelled",
  "appointment_completed",
  "appointment_no_show",
  "appointment_reminder_scheduled",
  "campaign_created",
  "campaign_updated",
  "growth_report_generated",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|api[-_]?key|otp|authorization|cookie|bank|pan|aadhaar|ssn/i;

/**
 * Removes sensitive keys from audit metadata before persistence.
 */
export function sanitizeAuditMetadata(
  metadata: Record<string, unknown>
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      sanitized[key] = sanitizeAuditMetadata(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export interface RecordAuditLogInput {
  organizationId: string;
  actorUserId: string | null;
  action: AuditAction;
  resourceType:
    | "contact"
    | "lead"
    | "lead_activity"
    | "conversation"
    | "message"
    | "ai_agent"
    | "knowledge_document"
    | "automation_rule"
    | "automation_run"
    | "follow_up_task"
    | "task_reminder"
    | "notification"
    | "notification_delivery"
    | "notification_preference"
    | "consent_record"
    | "professional"
    | "brand_passport"
    | "brand_passport_version"
    | "credential"
    | "credential_evidence"
    | "disclosure"
    | "brand_fact"
    | "testimonial"
    | "brand_asset"
    | "trust_page"
    | "trust_page_version"
    | "content_project"
    | "content_version"
    | "content_template"
    | "compliance_preflight_run"
    | "compliance_finding"
    | "content_review_request"
    | "content_review_decision"
    | "content_publication_authorization"
    | "compliance_policy"
    | "enquiry_submission"
    | "appointment_type"
    | "availability_rule"
    | "appointment"
    | "appointment_reminder"
    | "campaign"
    | "campaign_link"
    | "monthly_growth_report";
  resourceId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function recordAuditLog(
  executor: DbExecutor,
  input: RecordAuditLogInput
): Promise<void> {
  await executor.insert(auditLogs).values({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    metadata: sanitizeAuditMetadata(input.metadata ?? {}),
    ipAddress: input.ipAddress ?? null,
    createdAt: new Date(),
  });
}

