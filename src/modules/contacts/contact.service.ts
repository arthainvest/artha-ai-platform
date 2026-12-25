import { getDb, type Database } from "@/db";
import {
  buildPaginationMeta,
  type PaginatedResult,
} from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { findOrganizationMembership } from "@/modules/organizations/organization.repository";
import {
  type ContactRecord,
  findContactById,
  findPotentialDuplicateContacts,
  insertContact,
  listContactsPaginated,
  updateContactById,
} from "./contact.repository";
import {
  contactIdParamSchema,
  createContactSchema,
  type DuplicateContactWarning,
  listContactsQuerySchema,
  type SafeContact,
  updateContactSchema,
} from "./contact.schemas";

export function toSafeContact(row: ContactRecord): SafeContact {
  return {
    id: row.id,
    organizationId: row.organizationId,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    phone: row.phone,
    source: row.source,
    lifecycleStatus: row.lifecycleStatus,
    assignedUserId: row.assignedUserId,
    metadata: row.metadata,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function buildDuplicateWarnings(
  matches: ContactRecord[],
  email?: string | null,
  phone?: string | null
): DuplicateContactWarning[] {
  return matches.map((match) => {
    const emailMatch = Boolean(
      email && match.email && match.email.toLowerCase() === email.toLowerCase()
    );
    const phoneMatch = Boolean(phone && match.phone && match.phone === phone);

    const matchReason: DuplicateContactWarning["matchReason"] =
      emailMatch && phoneMatch
        ? "email_and_phone"
        : emailMatch
          ? "email"
          : "phone";

    return {
      id: match.id,
      firstName: match.firstName,
      lastName: match.lastName,
      email: match.email,
      phone: match.phone,
      matchReason,
    };
  });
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

function formatZodIssues(
  issues: { path: PropertyKey[]; message: string }[]
): string {
  return issues
    .map((i) =>
      i.path.length > 0 ? `${i.path.map(String).join(".")}: ${i.message}` : i.message
    )
    .join("; ");
}

export async function createContact(
  context: AuthorizedRequestContext,
  rawInput: unknown,
  db: Database = getDb()
): Promise<{
  contact: SafeContact;
  duplicateWarnings: DuplicateContactWarning[];
}> {
  const parsed = createContactSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const input = parsed.data;
  const organizationId = context.organization.id;

  if (input.assignedUserId) {
    await assertActiveOrgMember(db, organizationId, input.assignedUserId);
  }

  const potentialDuplicates = await findPotentialDuplicateContacts(
    db,
    organizationId,
    {
      email: input.email,
      phone: input.phone,
    }
  );

  const created = await db.transaction(async (tx) => {
    const now = new Date();
    const row = await insertContact(tx, {
      organizationId,
      firstName: input.firstName,
      lastName: input.lastName ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      source: input.source,
      lifecycleStatus: input.lifecycleStatus,
      assignedUserId: input.assignedUserId ?? null,
      metadata: input.metadata,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "contact_created",
      resourceType: "contact",
      resourceId: row.id,
      metadata: {
        source: row.source,
        lifecycleStatus: row.lifecycleStatus,
        assignedUserId: row.assignedUserId,
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "contact.created",
      aggregateType: "contact",
      aggregateId: row.id,
      payload: {
        contactId: row.id,
        source: row.source,
        lifecycleStatus: row.lifecycleStatus,
        assignedUserId: row.assignedUserId,
      },
      actorType: "user",
      actorUserId: context.user.id,
      origin: "api",
    });

    return row;
  });

  return {
    contact: toSafeContact(created),
    duplicateWarnings: buildDuplicateWarnings(
      potentialDuplicates,
      created.email,
      created.phone
    ),
  };
}

export async function listContacts(
  context: AuthorizedRequestContext,
  rawQuery: Record<string, unknown>,
  db: Database = getDb()
): Promise<PaginatedResult<SafeContact>> {
  const parsed = listContactsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const query = parsed.data;
  const { rows, total } = await listContactsPaginated(
    db,
    context.organization.id,
    query
  );

  return {
    data: rows.map(toSafeContact),
    pagination: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getContactById(
  context: AuthorizedRequestContext,
  rawContactId: string,
  db: Database = getDb()
): Promise<SafeContact> {
  const parsedId = contactIdParamSchema.safeParse(rawContactId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid contact ID format");
  }

  const row = await findContactById(
    db,
    context.organization.id,
    parsedId.data
  );
  if (!row) {
    throw new NotFoundError("Contact not found");
  }

  return toSafeContact(row);
}

export async function updateContact(
  context: AuthorizedRequestContext,
  rawContactId: string,
  rawInput: unknown,
  db: Database = getDb()
): Promise<SafeContact> {
  const parsedId = contactIdParamSchema.safeParse(rawContactId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid contact ID format");
  }

  const parsed = updateContactSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(formatZodIssues(parsed.error.issues));
  }

  const organizationId = context.organization.id;
  const contactId = parsedId.data;
  const existing = await findContactById(db, organizationId, contactId);
  if (!existing) {
    throw new NotFoundError("Contact not found");
  }

  const input = parsed.data;
  if (input.assignedUserId) {
    await assertActiveOrgMember(db, organizationId, input.assignedUserId);
  }

  const updated = await db.transaction(async (tx) => {
    const row = await updateContactById(tx, organizationId, contactId, {
      ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
      ...(input.lastName !== undefined
        ? { lastName: input.lastName ?? null }
        : {}),
      ...(input.email !== undefined ? { email: input.email ?? null } : {}),
      ...(input.phone !== undefined ? { phone: input.phone ?? null } : {}),
      ...(input.source !== undefined ? { source: input.source } : {}),
      ...(input.lifecycleStatus !== undefined
        ? { lifecycleStatus: input.lifecycleStatus }
        : {}),
      ...(input.assignedUserId !== undefined
        ? { assignedUserId: input.assignedUserId ?? null }
        : {}),
      ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
    });

    if (!row) {
      throw new NotFoundError("Contact not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "contact_updated",
      resourceType: "contact",
      resourceId: row.id,
      metadata: {
        updatedFields: Object.keys(input),
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "contact.updated",
      aggregateType: "contact",
      aggregateId: row.id,
      payload: {
        contactId: row.id,
        lifecycleStatus: row.lifecycleStatus,
        updatedFields: Object.keys(input),
      },
      actorType: "user",
      actorUserId: context.user.id,
      origin: "api",
    });

    return row;
  });

  return toSafeContact(updated);
}

export async function archiveContact(
  context: AuthorizedRequestContext,
  rawContactId: string,
  db: Database = getDb()
): Promise<SafeContact> {
  const parsedId = contactIdParamSchema.safeParse(rawContactId);
  if (!parsedId.success) {
    throw new ValidationError("Invalid contact ID format");
  }

  const organizationId = context.organization.id;
  const contactId = parsedId.data;
  const existing = await findContactById(db, organizationId, contactId);
  if (!existing) {
    throw new NotFoundError("Contact not found");
  }

  if (existing.lifecycleStatus === "archived") {
    return toSafeContact(existing);
  }

  const archived = await db.transaction(async (tx) => {
    const row = await updateContactById(tx, organizationId, contactId, {
      lifecycleStatus: "archived",
    });

    if (!row) {
      throw new NotFoundError("Contact not found");
    }

    await recordAuditLog(tx, {
      organizationId,
      actorUserId: context.user.id,
      action: "contact_archived",
      resourceType: "contact",
      resourceId: row.id,
      metadata: {
        previousLifecycleStatus: existing.lifecycleStatus,
      },
    });

    await publishDomainEvent(tx, {
      organizationId,
      eventType: "contact.archived",
      aggregateType: "contact",
      aggregateId: row.id,
      payload: {
        contactId: row.id,
        previousLifecycleStatus: existing.lifecycleStatus,
      },
      actorType: "user",
      actorUserId: context.user.id,
      origin: "api",
    });

    return row;
  });

  return toSafeContact(archived);
}

