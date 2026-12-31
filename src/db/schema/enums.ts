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
  "appointment_scheduled",
  "follow_up",
  "converted",
  "lost",
  "archived",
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

export const taskReminderTypeEnum = pgEnum("task_reminder_type", [
  "24h_before",
  "1h_before",
  "at_due",
]);

export const taskReminderStatusEnum = pgEnum("task_reminder_status", [
  "pending",
  "processing",
  "processed",
  "cancelled",
  "failed",
]);

export const notificationTypeEnum = pgEnum("notification_type", [
  "task_assigned",
  "task_reassigned",
  "task_due_soon",
  "task_due",
  "task_overdue",
  "lead_assigned",
  "conversation_assigned",
  "human_handoff_requested",
  "automation_notification",
  "automation_failed",
]);

export const notificationChannelEnum = pgEnum("notification_channel", [
  "in_app",
  "email",
  "whatsapp",
  "sms",
]);

export const notificationDeliveryStatusEnum = pgEnum(
  "notification_delivery_status",
  [
    "pending",
    "processing",
    "provider_accepted",
    "delivered",
    "retry_scheduled",
    "failed",
    "suppressed",
    "cancelled",
    "delivery_unknown",
  ]
);

export const communicationPurposeEnum = pgEnum("communication_purpose", [
  "service",
  "marketing",
  "internal",
]);

export const verticalTypeEnum = pgEnum("vertical_type", [
  "mfd",
  "insurance",
  "wealth",
  "financial_planning",
  "ca",
  "loan_dsa",
]);

export const professionalStatusEnum = pgEnum("professional_status", [
  "draft",
  "active",
  "suspended",
  "archived",
]);

export const onboardingStatusEnum = pgEnum("onboarding_status", [
  "not_started",
  "in_progress",
  "ready_for_review",
  "completed",
]);

export const brandPassportLifecycleEnum = pgEnum(
  "brand_passport_lifecycle",
  ["draft", "active", "archived"]
);

export const brandPassportVersionStatusEnum = pgEnum(
  "brand_passport_version_status",
  ["draft", "submitted", "approved", "rejected", "superseded"]
);

export const credentialTypeEnum = pgEnum("credential_type", [
  "amfi_arn",
  "euin",
  "nism_va",
  "registration",
  "certification",
  "other",
]);

export const credentialLifecycleEnum = pgEnum("credential_lifecycle", [
  "draft",
  "submitted",
  "under_review",
  "active",
  "rejected",
  "expired",
  "revoked",
  "archived",
]);

export const credentialVerificationEnum = pgEnum("credential_verification", [
  "self_reported",
  "submitted",
  "under_review",
  "internally_approved",
  "independently_verified",
  "rejected",
  "expired",
  "revoked",
]);

export const disclosureCategoryEnum = pgEnum("disclosure_category", [
  "general_business",
  "educational_content",
  "professional_registration",
  "product_related",
  "channel_specific",
  "vertical_specific",
]);

export const trustItemVersionStatusEnum = pgEnum("trust_item_version_status", [
  "draft",
  "submitted",
  "approved",
  "rejected",
  "superseded",
  "withdrawn",
]);

export const brandFactTypeEnum = pgEnum("brand_fact_type", [
  "years_of_experience",
  "business_established",
  "specialization",
  "service_area",
  "service",
  "language",
  "education",
  "award",
  "achievement",
  "positioning_statement",
  "approved_cta",
  "clients_served",
  "aum_claim",
]);

export const brandAssetTypeEnum = pgEnum("brand_asset_type", [
  "business_logo",
  "profile_photo",
  "brand_illustration",
  "banner_image",
  "brand_guideline_pdf",
  "content_reference",
]);

export const brandAssetStatusEnum = pgEnum("brand_asset_status", [
  "uploaded",
  "approved",
  "revoked",
  "archived",
]);

export const trustPageStatusEnum = pgEnum("trust_page_status", [
  "draft",
  "published",
  "unpublished",
  "suspended",
  "archived",
]);

export const contentTypeEnum = pgEnum("content_type", [
  "linkedin_post",
  "instagram_caption",
  "facebook_post",
  "whatsapp_educational_draft",
  "email_newsletter_draft",
  "educational_article",
  "investor_awareness_post",
  "professional_introduction",
  "faq_draft",
  "website_section_copy",
  "reel_script",
  "festival_greeting",
  "educational_carousel",
]);

export const contentProjectStatusEnum = pgEnum("content_project_status", [
  "draft",
  "generating",
  "generation_failed",
  "ready_for_compliance_review",
  "archived",
]);

export const contentSourceTypeEnum = pgEnum("content_source_type", [
  "ai_generated",
  "manually_created",
  "manually_edited",
  "regenerated",
  "template_based",
]);

export const contentGenerationStatusEnum = pgEnum(
  "content_generation_status",
  [
    "queued",
    "processing",
    "succeeded",
    "failed",
    "blocked",
    "cancelled",
    "execution_unknown",
  ]
);


export const complianceClassificationEnum = pgEnum(
  "compliance_classification",
  ["green", "amber", "red"]
);

export const complianceRunStatusEnum = pgEnum("compliance_run_status", [
  "completed",
  "failed",
  "unavailable",
  "stale",
]);

export const complianceFindingSeverityEnum = pgEnum(
  "compliance_finding_severity",
  ["info", "warning", "blocking"]
);

export const contentReviewStatusEnum = pgEnum("content_review_status", [
  "submitted",
  "under_review",
  "changes_requested",
  "approved",
  "rejected",
  "withdrawn",
  "invalidated",
]);

export const publicationAuthStatusEnum = pgEnum("publication_auth_status", [
  "authorized",
  "revoked",
  "expired",
  "invalidated",
]);

export const enquirySubmissionStatusEnum = pgEnum("enquiry_submission_status", [
  "received",
  "matched",
  "ambiguous_review",
  "spam_blocked",
]);

export const appointmentModeEnum = pgEnum("appointment_mode", [
  "phone_call",
  "video_meeting",
  "in_person",
]);

export const appointmentStatusEnum = pgEnum("appointment_status", [
  "pending_confirmation",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
  "rescheduled",
]);

export const availabilityExceptionTypeEnum = pgEnum(
  "availability_exception_type",
  ["unavailable", "holiday", "leave", "custom_window", "closure"]
);

export const analyticsEventSourceEnum = pgEnum("analytics_event_source", [
  "public_client",
  "server_interaction",
  "server_authoritative",
]);

export const campaignStatusEnum = pgEnum("campaign_status", [
  "draft",
  "active",
  "paused",
  "archived",
]);

export const attributionModelEnum = pgEnum("attribution_model", [
  "first_touch",
  "last_touch",
]);

export const growthReportStatusEnum = pgEnum("growth_report_status", [
  "generating",
  "completed",
  "failed",
]);

export const platformRoleEnum = pgEnum("platform_role", [
  "platform_admin",
  "platform_reviewer",
]);

export const platformMembershipStatusEnum = pgEnum(
  "platform_membership_status",
  ["active", "suspended", "revoked"]
);

export const reviewAssignmentScopeEnum = pgEnum("review_assignment_scope", [
  "credential",
  "content",
]);

export const reviewAssignmentStatusEnum = pgEnum("review_assignment_status", [
  "active",
  "completed",
  "revoked",
]);
