import { z } from "zod";
import { UnprocessableEntityError } from "@/modules/authorization/authorization.errors";

export const INTERNAL_TEMPLATE_KEYS = [
  "advisor_task_assigned",
  "advisor_task_reminder",
  "advisor_overdue_task",
  "human_handoff_requested",
  "automation_execution_failed",
] as const;

export type TemplateKey = (typeof INTERNAL_TEMPLATE_KEYS)[number];

export interface RenderedTemplate {
  templateKey: TemplateKey;
  templateVersion: number;
  subject: string;
  text: string;
  html: string;
}

const paramsSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    summary: z.string().trim().min(1).max(500).optional(),
    resourceId: z.string().trim().max(128).optional(),
    dueAtIso: z.string().trim().max(64).optional(),
  })
  .strict();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isApprovedTemplateKey(key: string): key is TemplateKey {
  return (INTERNAL_TEMPLATE_KEYS as readonly string[]).includes(key);
}

/**
 * Restricted, versioned template renderer with HTML escaping and plain-text
 * fallback. Customer-facing templates are intentionally excluded in B8.
 */
export function renderNotificationTemplate(
  templateKey: string,
  rawParams: Record<string, unknown>
): RenderedTemplate {
  if (!isApprovedTemplateKey(templateKey)) {
    throw new UnprocessableEntityError(
      `Template "${templateKey}" is not an approved notification template`
    );
  }

  const parsed = paramsSchema.safeParse(rawParams);
  if (!parsed.success) {
    throw new UnprocessableEntityError(
      `Invalid template parameters: ${parsed.error.issues.map((i) => i.message).join("; ")}`
    );
  }
  const p = parsed.data;

  const subjectPrefix: Record<TemplateKey, string> = {
    advisor_task_assigned: "[Artha AI] Follow-up Task Assigned",
    advisor_task_reminder: "[Artha AI] Follow-up Task Reminder",
    advisor_overdue_task: "[Artha AI] Overdue Follow-up Task",
    human_handoff_requested: "[Artha AI] Human Advisor Handoff Requested",
    automation_execution_failed: "[Artha AI] Automation Execution Failed",
  };

  const subject = `${subjectPrefix[templateKey]}: ${p.title}`.slice(0, 200);
  const lines = [
    subjectPrefix[templateKey],
    `Title: ${p.title}`,
    ...(p.summary ? [`Details: ${p.summary}`] : []),
    ...(p.dueAtIso ? [`Due At (UTC): ${p.dueAtIso}`] : []),
    ...(p.resourceId ? [`Reference ID: ${p.resourceId}`] : []),
  ];

  const text = lines.join("\n");
  const html = `<div style="font-family:sans-serif;line-height:1.5">${lines
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("")}</div>`;

  return {
    templateKey,
    templateVersion: 1,
    subject,
    text,
    html,
  };
}

