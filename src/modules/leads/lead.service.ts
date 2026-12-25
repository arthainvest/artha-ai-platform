import { getDb, type Database } from "@/db";
import {
  buildPaginationMeta,
  type PaginatedResult,
} from "@/lib/pagination";
import { recordLeadActivity } from "@/modules/activities/activity.service";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { findContactById } from "@/modules/contacts/contact.repository";
import { findOrganizationMembership } from "@/modules/organizations/organization.repository";
import {
  findLeadById,
  insertLead,
  type LeadRecord,
  listLeadsPaginated,
  updateLeadById,
} from "./lead.repository";
import {
  assignLeadSchema,
  changeLeadStatusSchema,
  createLeadSchema,
  leadIdParamSchema,
  listLeadsQuerySchema,
  type SafeLead,
  toMinorUnits,
  updateLeadSchema,
} from "./lead.schemas";
import { evaluateLeadTransition } from "./lead.transitions";

export function toSafeLead(row: LeadRecord): SafeLead {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contactId: row.contactId,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    source: row.source,
    assignedUserId: row.assignedUserId,
    productInterest: row.productInterest,
    budgetMin: row.budgetMin,
    budgetMax: row.budgetMax,
    budgetCurrency: row.budgetCurrency,
    budgetProvenance: row.budgetProvenance,
    investmentHorizon: row.investmentHorizon,
    nextFollowUpAt: row.nextFollowUpAt,
    convertedAt: row.convertedAt,
    lostReason: row.lostReason,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function formatZodIssues(
  issues: { path: PropertyKey[]; message: string }[]
): string {
  return issues
    .map((i) =>
      i.path.length > 0 ? `${i.path.map(String).join(".")}: ${i.message}` : i.message
    )
    .join("; ");
}

async function assertActiveOrgMember(
  db: Database,
  organizationId: string,
  userId: string
): Promise<void> {
  const membership = await findOrganizationMembership(
    db,
    organizationId,
    userId
  );
  if (!membership || membership.status !== "active") {
    throw new ValidationError(
      "Assigned user must be an active member of this organization"
    );
  }
}

export async function createLead(
  context: AuthorizedRequestContext,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeLead> {
  const parsed = createLeadSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const input = parsed.data;
  const organizationId = context.organization.id;

  const contact = await findContactById(db, organizationId, input.contactId);
  if (!contact || contact.lifecycleStatus === "archived") {
    throw new NotFoundError("Contact not found in this organization");
  }

  if (input.assignedUserId) {
    await assertActiveOrgMember(db, organizationId, input.assignedUserId);
  }

  const created = await db.transaction(async (tx) => {
    const now = new Date();
    const lead = await insertLead(tx, {
      organizationId,
      contactId: contact.id,
      title: input.title,
      description: input.description ?? null,
      status: "new",
      priority: input.priority,
      source: input.source,
      assignedUserId: input.assignedUserId ?? null,
      productInterest: input.productInterest ?? null,
      budgetMin: input.budgetMin ?? null,
      budgetMax: input.budgetMax ?? null,
      budgetCurrency: input.budgetCurrency,
      budgetProvenance: input.budgetProvenance,
      investmentHorizon: input.investmentHorizon ?? null,
      nextFollowUpAt: input.nextFollowUpAt ?? null,
      createdAt: now,
      updatedAt: now,
    });

    await recordLeadActivity(tx, {
      organizationId,
      leadId: lead.id,
      actorUserId: context.user.id,
      activityType: "lead_created",
      description: `Lead "${lead.title}" created`,
      metadata: {
        status: lead.status,
        priority: lead.priority,
        budgetProvenance: lead.budgetProvenance,
      },
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "lead_created",
      resourceType: "lead",
      resourceId: lead.id,
      metadata: {
        contactId: lead.contactId,
        priority: lead.priority,
        assignedUserId: lead.assignedUserId,
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "lead.created",
      aggregateType: "lead",
      aggregateId: lead.id,
      payload: {
        leadId: lead.id,
        contactId: lead.contactId,
        leadStatus: lead.status,
        priority: lead.priority,
        source: lead.source,
        productInterest: lead.productInterest,
        assignedUserId: lead.assignedUserId,
        budgetMin: lead.budgetMin,
        budgetMax: lead.budgetMax,
      },
      actorType: "user",
      actorUserId: context.user.id,
      origin: "api",
    });

    return lead;
  });

  return toSafeLead(created);
}

export async function listLeads(
  context: AuthorizedRequestContext,
  rawQuery: Record<string, unknown>,
  db: Database = getDb()
): Promise<PaginatedResult<SafeLead>> {
  const parsed = listLeadsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const query = parsed.data;
  const { rows, total } = await listLeadsPaginated(
    db,
    context.organization.id,
    query
  );

  return {
    data: rows.map(toSafeLead),
    pagination: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getLeadById(
  context: AuthorizedRequestContext,
  rawLeadId: string,
  db: Database = getDb()
): Promise<SafeLead> {
  const parsedId = leadIdParamSchema.safeParse(rawLeadId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid lead ID format");
  }

  const lead = await findLeadById(db, context.organization.id, parsedId.data);
  if (!lead) {
    throw new NotFoundError("Lead not found");
  }

  return toSafeLead(lead);
}

export async function updateLead(
  context: AuthorizedRequestContext,
  rawLeadId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeLead> {
  const parsedId = leadIdParamSchema.safeParse(rawLeadId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid lead ID format");
  }

  const parsed = updateLeadSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const organizationId = context.organization.id;
  const leadId = parsedId.data;
  const existing = await findLeadById(db, organizationId, leadId);
  if (!existing || existing.archivedAt) {
    throw new NotFoundError("Lead not found");
  }

  const input = parsed.data;
  const effectiveMin =
    input.budgetMin !== undefined ? input.budgetMin : existing.budgetMin;
  const effectiveMax =
    input.budgetMax !== undefined ? input.budgetMax : existing.budgetMax;

  if (
    effectiveMin &&
    effectiveMax &&
    toMinorUnits(effectiveMin) > toMinorUnits(effectiveMax)
  ) {
    throw new ValidationError("budgetMin cannot exceed budgetMax");
  }

  // Prevent silently upgrading AI-extracted provenance without explicit budget update
  if (
    existing.budgetProvenance === "ai_extracted" &&
    input.budgetProvenance === "advisor_verified" &&
    input.budgetMin === undefined &&
    input.budgetMax === undefined
  ) {
    throw new UnprocessableEntityError(
      "Cannot upgrade ai_extracted budget provenance to advisor_verified without verifying budget amounts"
    );
  }

  const updated = await db.transaction(async (tx) => {
    const row = await updateLeadById(tx, organizationId, leadId, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined
        ? { description: input.description ?? null }
        : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.source !== undefined ? { source: input.source } : {}),
      ...(input.productInterest !== undefined
        ? { productInterest: input.productInterest ?? null }
        : {}),
      ...(input.budgetMin !== undefined
        ? { budgetMin: input.budgetMin ?? null }
        : {}),
      ...(input.budgetMax !== undefined
        ? { budgetMax: input.budgetMax ?? null }
        : {}),
      ...(input.budgetCurrency !== undefined
        ? { budgetCurrency: input.budgetCurrency }
        : {}),
      ...(input.budgetProvenance !== undefined
        ? { budgetProvenance: input.budgetProvenance }
        : {}),
      ...(input.investmentHorizon !== undefined
        ? { investmentHorizon: input.investmentHorizon ?? null }
        : {}),
      ...(input.nextFollowUpAt !== undefined
        ? { nextFollowUpAt: input.nextFollowUpAt ?? null }
        : {}),
    });

    if (!row) {
      throw new NotFoundError("Lead not found");
    }

    const updatedFields = Object.keys(input);
    const activityType =
      input.nextFollowUpAt !== undefined && updatedFields.length === 1
        ? "follow_up_scheduled"
        : "lead_updated";

    await recordLeadActivity(tx, {
      organizationId,
      leadId: row.id,
      actorUserId: context.user.id,
      activityType,
      description: `Lead updated (${updatedFields.join(", ")})`,
      metadata: { updatedFields },
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "lead_updated",
      resourceType: "lead",
      resourceId: row.id,
      metadata: { updatedFields },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "lead.updated",
      aggregateType: "lead",
      aggregateId: row.id,
      payload: {
        leadId: row.id,
        contactId: row.contactId,
        leadStatus: row.status,
        priority: row.priority,
        productInterest: row.productInterest,
        updatedFields,
      },
      actorType: "user",
      actorUserId: context.user.id,
      origin: "api",
    });

    return row;
  });

  return toSafeLead(updated);
}

export async function changeLeadStatus(
  context: AuthorizedRequestContext,
  rawLeadId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeLead> {
  const parsedId = leadIdParamSchema.safeParse(rawLeadId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid lead ID format");
  }

  const parsed = changeLeadStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const organizationId = context.organization.id;
  const leadId = parsedId.data;
  const existing = await findLeadById(db, organizationId, leadId);
  if (!existing || existing.archivedAt) {
    throw new NotFoundError("Lead not found");
  }

  const decision = evaluateLeadTransition(
    existing.status,
    parsed.data.status,
    parsed.data.lostReason
  );

  const updated = await db.transaction(async (tx) => {
    const row = await updateLeadById(tx, organizationId, leadId, {
      status: decision.toStatus,
      ...(decision.convertedAt ? { convertedAt: decision.convertedAt } : {}),
      ...(decision.lostReason !== undefined
        ? { lostReason: decision.lostReason }
        : {}),
    });

    if (!row) {
      throw new NotFoundError("Lead not found");
    }

    await recordLeadActivity(tx, {
      organizationId,
      leadId: row.id,
      actorUserId: context.user.id,
      activityType: decision.activityType,
      description: `Status changed from "${decision.fromStatus}" to "${decision.toStatus}"`,
      metadata: {
        fromStatus: decision.fromStatus,
        toStatus: decision.toStatus,
        ...(decision.lostReason ? { lostReason: decision.lostReason } : {}),
      },
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "lead_status_changed",
      resourceType: "lead",
      resourceId: row.id,
      metadata: {
        fromStatus: decision.fromStatus,
        toStatus: decision.toStatus,
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "lead.status_changed",
      aggregateType: "lead",
      aggregateId: row.id,
      payload: {
        leadId: row.id,
        contactId: row.contactId,
        fromStatus: decision.fromStatus,
        leadStatus: decision.toStatus,
        priority: row.priority,
      },
      actorType: "user",
      actorUserId: context.user.id,
      origin: "api",
    });

    if (decision.toStatus === "converted" || decision.toStatus === "lost") {
      await publishDomainEvent(tx, {
        organizationId,
        eventType:
          decision.toStatus === "converted" ? "lead.converted" : "lead.lost",
        aggregateType: "lead",
        aggregateId: row.id,
        payload: {
          leadId: row.id,
          contactId: row.contactId,
          leadStatus: decision.toStatus,
        },
        actorType: "user",
        actorUserId: context.user.id,
        origin: "api",
      });
    }

    return row;
  });

  return toSafeLead(updated);
}

export async function assignLead(
  context: AuthorizedRequestContext,
  rawLeadId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeLead> {
  const parsedId = leadIdParamSchema.safeParse(rawLeadId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid lead ID format");
  }

  const parsed = assignLeadSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const organizationId = context.organization.id;
  const leadId = parsedId.data;
  const existing = await findLeadById(db, organizationId, leadId);
  if (!existing || existing.archivedAt) {
    throw new NotFoundError("Lead not found");
  }

  const nextAssignee = parsed.data.assignedUserId;
  if (nextAssignee) {
    await assertActiveOrgMember(db, organizationId, nextAssignee);
  }

  const previousAssignee = existing.assignedUserId;

  const updated = await db.transaction(async (tx) => {
    const row = await updateLeadById(tx, organizationId, leadId, {
      assignedUserId: nextAssignee,
    });

    if (!row) {
      throw new NotFoundError("Lead not found");
    }

    const activityType = previousAssignee ? "reassigned" : "assigned";

    await recordLeadActivity(tx, {
      organizationId,
      leadId: row.id,
      actorUserId: context.user.id,
      activityType,
      description: nextAssignee
        ? `Lead ${activityType} to advisor`
        : "Lead unassigned",
      metadata: {
        previousAssigneeId: previousAssignee,
        newAssigneeId: nextAssignee,
      },
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "lead_assigned",
      resourceType: "lead",
      resourceId: row.id,
      metadata: {
        previousAssigneeId: previousAssignee,
        newAssigneeId: nextAssignee,
      },
    });

    if (previousAssignee !== nextAssignee) {
      await publishDomainEvent(tx, {
        organizationId,
        eventType: "lead.assigned",
        aggregateType: "lead",
        aggregateId: row.id,
        payload: {
          leadId: row.id,
          contactId: row.contactId,
          previousAssigneeId: previousAssignee,
          assignedUserId: nextAssignee,
        },
        actorType: "user",
        actorUserId: context.user.id,
        origin: "api",
      });
    }

    return row;
  });

  return toSafeLead(updated);
}

export async function archiveLead(
  context: AuthorizedRequestContext,
  rawLeadId: string,
  db: Database = getDb()
): Promise<SafeLead> {
  const parsedId = leadIdParamSchema.safeParse(rawLeadId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid lead ID format");
  }

  const organizationId = context.organization.id;
  const leadId = parsedId.data;
  const existing = await findLeadById(db, organizationId, leadId);
  if (!existing) {
    throw new NotFoundError("Lead not found");
  }

  if (existing.archivedAt) {
    return toSafeLead(existing);
  }

  const archived = await db.transaction(async (tx) => {
    const now = new Date();
    const row = await updateLeadById(tx, organizationId, leadId, {
      archivedAt: now,
    });

    if (!row) {
      throw new NotFoundError("Lead not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "lead_archived",
      resourceType: "lead",
      resourceId: row.id,
      metadata: {
        statusAtArchive: existing.status,
      },
    });

    return row;
  });

  return toSafeLead(archived);
}

