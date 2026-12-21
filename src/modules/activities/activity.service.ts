import { getDb, type Database } from "@/db";
import {
  buildPaginationMeta,
  type PaginatedResult,
} from "@/lib/pagination";
import {
  type DbExecutor,
  recordAuditLog,
  sanitizeAuditMetadata,
} from "@/modules/audit/audit.service";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { findLeadById } from "@/modules/leads/lead.repository";
import { leadIdParamSchema } from "@/modules/leads/lead.schemas";
import {
  insertLeadActivity,
  type LeadActivityRecord,
  listLeadActivitiesPaginated,
} from "./activity.repository";
import {
  addActivityNoteSchema,
  type LeadActivityType,
  listActivitiesQuerySchema,
  type SafeLeadActivity,
} from "./activity.schemas";

export function toSafeLeadActivity(row: LeadActivityRecord): SafeLeadActivity {
  return {
    id: row.id,
    organizationId: row.organizationId,
    leadId: row.leadId,
    actorUserId: row.actorUserId,
    activityType: row.activityType,
    description: row.description,
    metadata: row.metadata,
    createdAt: row.createdAt,
  };
}

/**
 * Records a system or user-initiated activity inside an active transaction/executor.
 */
export async function recordLeadActivity(
  executor: DbExecutor,
  input: {
    organizationId: string;
    leadId: string;
    actorUserId: string | null;
    activityType: LeadActivityType;
    description: string;
    metadata?: Record<string, unknown>;
  }
): Promise<LeadActivityRecord> {
  return insertLeadActivity(executor, {
    organizationId: input.organizationId,
    leadId: input.leadId,
    actorUserId: input.actorUserId,
    activityType: input.activityType,
    description: input.description,
    metadata: sanitizeAuditMetadata(input.metadata ?? {}),
    createdAt: new Date(),
  });
}

export async function listLeadActivities(
  context: AuthorizedRequestContext,
  rawLeadId: string,
  rawQuery: Record<string, unknown>,
  db: Database = getDb()
): Promise<PaginatedResult<SafeLeadActivity>> {
  const parsedLeadId = leadIdParamSchema.safeParse(rawLeadId);
  if (!parsedLeadId.success) {
    throw new ValidationError("Invalid lead ID format");
  }

  const parsedQuery = listActivitiesQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    throw new ValidationError(
      parsedQuery.error.issues.map((i) => i.message).join("; ")
    );
  }

  const organizationId = context.organization.id;
  const leadId = parsedLeadId.data;

  const lead = await findLeadById(db, organizationId, leadId);
  if (!lead) {
    throw new NotFoundError("Lead not found");
  }

  const { rows, total } = await listLeadActivitiesPaginated(
    db,
    organizationId,
    leadId,
    parsedQuery.data
  );

  return {
    data: rows.map(toSafeLeadActivity),
    pagination: buildPaginationMeta(
      parsedQuery.data.page,
      parsedQuery.data.limit,
      total
    ),
  };
}

export async function addLeadNoteActivity(
  context: AuthorizedRequestContext,
  rawLeadId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeLeadActivity> {
  const parsedLeadId = leadIdParamSchema.safeParse(rawLeadId);
  if (!parsedLeadId.success) {
    throw new ValidationError("Invalid lead ID format");
  }

  const parsedInput = addActivityNoteSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    throw new ValidationError(
      parsedInput.error.issues.map((i) => i.message).join("; ")
    );
  }

  const organizationId = context.organization.id;
  const leadId = parsedLeadId.data;

  const lead = await findLeadById(db, organizationId, leadId);
  if (!lead) {
    throw new NotFoundError("Lead not found");
  }

  const activity = await db.transaction(async (tx) => {
    const created = await recordLeadActivity(tx, {
      organizationId,
      leadId,
      actorUserId: context.user.id,
      activityType: "note_added",
      description: parsedInput.data.description,
      metadata: parsedInput.data.metadata,
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "activity_note_added",
      resourceType: "lead_activity",
      resourceId: created.id,
      metadata: { leadId },
    });

    return created;
  });

  return toSafeLeadActivity(activity);
}

