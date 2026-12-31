import { and, eq } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { automationRules } from "@/db/schema/automations";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { assertFeatureEntitled } from "./entitlements.service";

export interface PlatformAutomationTemplateDefinition {
  templateKey: string;
  versionNumber: number;
  name: string;
  description: string;
  category: string;
  vertical: "mfd";
  triggerEventType: string;
  conditions: Record<string, unknown>;
  actions: Array<Record<string, unknown>>;
  requiresConsentCheck: boolean;
}

export const PLATFORM_AUTOMATION_TEMPLATES: readonly PlatformAutomationTemplateDefinition[] =
  [
    {
      templateKey: "v1-new-enquiry-followup",
      versionNumber: 1,
      name: "New Trust Page Enquiry Follow-Up Task",
      description:
        "Creates an advisor follow-up task and internal notification when a public enquiry arrives.",
      category: "enquiry_followup",
      vertical: "mfd",
      triggerEventType: "enquiry.received",
      conditions: { all: [] },
      actions: [
        {
          type: "create_follow_up_task",
          title: "Follow up on Trust Page enquiry",
          dueInHours: 4,
          priority: "high",
        },
        {
          type: "enqueue_internal_notification",
          title: "New Trust Page Enquiry",
          body: "Review and respond to the newly received enquiry.",
        },
      ],
      requiresConsentCheck: true,
    },
    {
      templateKey: "v1-appointment-booked-notify",
      versionNumber: 1,
      name: "Appointment Booked Internal Notification",
      description: "Notifies the advisor when a visitor books an appointment.",
      category: "appointment_workflow",
      vertical: "mfd",
      triggerEventType: "appointment.booked",
      conditions: { all: [] },
      actions: [
        {
          type: "enqueue_internal_notification",
          title: "New Appointment Booked",
          body: "A prospect booked an appointment via your Trust Page.",
        },
      ],
      requiresConsentCheck: true,
    },
    {
      templateKey: "v1-appointment-completed-followup",
      versionNumber: 1,
      name: "Post-Appointment Follow-Up Task",
      description:
        "Schedules a follow-up task after an appointment is marked completed.",
      category: "appointment_workflow",
      vertical: "mfd",
      triggerEventType: "appointment.completed",
      conditions: { all: [] },
      actions: [
        {
          type: "create_follow_up_task",
          title: "Send post-consultation summary & next steps",
          dueInHours: 24,
          priority: "medium",
        },
      ],
      requiresConsentCheck: true,
    },
    {
      templateKey: "v1-appointment-no-show-followup",
      versionNumber: 1,
      name: "Appointment No-Show Reconnect Task",
      description:
        "Creates an internal follow-up task when an appointment is marked no-show (no unsolicited marketing).",
      category: "appointment_workflow",
      vertical: "mfd",
      triggerEventType: "appointment.no_show",
      conditions: { all: [] },
      actions: [
        {
          type: "create_follow_up_task",
          title: "Check in regarding missed consultation",
          dueInHours: 12,
          priority: "medium",
        },
      ],
      requiresConsentCheck: true,
    },
    {
      templateKey: "v1-credential-expiry-reminder",
      versionNumber: 1,
      name: "Credential Expiry Internal Alert",
      description:
        "Notifies the organization when a credential approaches or reaches expiry.",
      category: "trust_maintenance",
      vertical: "mfd",
      triggerEventType: "credential.expired",
      conditions: { all: [] },
      actions: [
        {
          type: "enqueue_internal_notification",
          title: "Credential Expired — Action Required",
          body: "Update and submit renewed registration evidence in Credential Vault.",
        },
      ],
      requiresConsentCheck: false,
    },
    {
      templateKey: "v1-content-review-pending",
      versionNumber: 1,
      name: "Pending Compliance Review Notification",
      description:
        "Notifies reviewers when a content version is submitted for compliance review.",
      category: "compliance_workflow",
      vertical: "mfd",
      triggerEventType: "compliance.review_requested",
      conditions: { all: [] },
      actions: [
        {
          type: "enqueue_internal_notification",
          title: "Content Review Requested",
          body: "A new content version is awaiting compliance review.",
        },
      ],
      requiresConsentCheck: false,
    },
    {
      templateKey: "v1-monthly-report-ready",
      versionNumber: 1,
      name: "Monthly Growth Report Ready Notification",
      description:
        "Notifies the professional when their monthly growth report snapshot is ready.",
      category: "reporting",
      vertical: "mfd",
      triggerEventType: "growth_report.generated",
      conditions: { all: [] },
      actions: [
        {
          type: "enqueue_internal_notification",
          title: "Monthly Growth Report Ready",
          body: "Your latest monthly growth report has been generated.",
        },
      ],
      requiresConsentCheck: false,
    },
  ];

export function listPlatformAutomationTemplates() {
  return PLATFORM_AUTOMATION_TEMPLATES;
}

/**
 * Instantiates a curated automation template into an organization's own
 * automation_rules row in 'draft' status (never silently activating external comms).
 */
export async function instantiateAutomationTemplateForOrg(
  ctx: AuthorizedRequestContext,
  templateKey: string,
  db: Database = getDb()
) {
  const env = getEnv();
  if (!env.AUTOMATION_TEMPLATES_ENABLED) {
    throw new UnprocessableEntityError("Automation templates are disabled");
  }

  await assertFeatureEntitled(
    ctx.organization.id,
    "automation_templates",
    db
  );

  const tpl = PLATFORM_AUTOMATION_TEMPLATES.find(
    (t) => t.templateKey === templateKey
  );
  if (!tpl) {
    throw new NotFoundError("Automation template not found");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const existing = await tx
      .select({ id: automationRules.id })
      .from(automationRules)
      .where(
        and(
          eq(automationRules.organizationId, ctx.organization.id),
          eq(automationRules.name, tpl.name)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictError(
        `Automation rule "${tpl.name}" has already been instantiated`
      );
    }

    const [rule] = await tx
      .insert(automationRules)
      .values({
        organizationId: ctx.organization.id,
        name: tpl.name,
        description: `${tpl.description} (Template: ${tpl.templateKey} v${tpl.versionNumber})`,
        triggerType: tpl.triggerEventType,
        conditions: tpl.conditions,
        actions: tpl.actions,
        status: "draft",
        createdBy: ctx.user.id,
      })
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "automation_rule_created",
      resourceType: "automation_rule",
      resourceId: rule!.id,
      metadata: {
        templateKey: tpl.templateKey,
        templateVersion: tpl.versionNumber,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "platform.automation_template_instantiated",
      aggregateType: "automation_rule",
      aggregateId: rule!.id,
      actorUserId: ctx.user.id,
      payload: {
        automationRuleId: rule!.id,
        templateKey: tpl.templateKey,
      },
    });

    return rule!;
  });
}

