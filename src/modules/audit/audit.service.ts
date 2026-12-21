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
  actorUserId: string;
  action: AuditAction;
  resourceType: "contact" | "lead" | "lead_activity";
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

