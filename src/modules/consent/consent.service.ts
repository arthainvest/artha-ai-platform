import { z } from "zod";
import { getDb, type Database } from "@/db";
import { consentRecords } from "@/db/schema/consent";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { findContactById } from "@/modules/contacts/contact.repository";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import {
  evaluateEffectiveConsent,
  sortConsentRecordsDeterministically,
  type EffectiveConsentEvaluation,
} from "./consent.policy";
import {
  findContactConsentRecords,
  listContactConsentHistoryPaginated,
  type ConsentRecord,
} from "./consent.repository";
import {
  listConsentsQuerySchema,
  recordConsentSchema,
  withdrawConsentSchema,
  type ConsentChannel,
  type ConsentType,
} from "./consent.schemas";

export type { ConsentRecord };

export async function recordContactConsent(
  ctx: AuthorizedRequestContext,
  contactId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<ConsentRecord> {
  const idParsed = z.string().uuid().safeParse(contactId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid contact ID");
  }
  const parsed = recordConsentSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const now = new Date();
  const grantedAt = parsed.data.grantedAt ?? now;
  if (grantedAt.getTime() > now.getTime() + 60_000) {
    throw new ValidationError("grantedAt cannot be in the future");
  }

  return db.transaction(async (tx) => {
    const contact = await findContactById(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!contact || contact.lifecycleStatus === "archived") {
      throw new NotFoundError("Contact not found in organization");
    }

    const existing = await findContactConsentRecords(
      tx,
      ctx.organization.id,
      contact.id,
      parsed.data.consentType,
      parsed.data.channel
    );
    const ordered = sortConsentRecordsDeterministically(
      existing.filter((r) => r.purpose === parsed.data.purpose)
    );
    const latest = ordered[0];
    if (
      latest &&
      latest.status === "withdrawn" &&
      latest.withdrawnAt &&
      grantedAt.getTime() <= latest.withdrawnAt.getTime()
    ) {
      throw new ValidationError(
        "Cannot record a stale consent grant older than or equal to the latest withdrawal"
      );
    }

    const rows = await tx
      .insert(consentRecords)
      .values({
        organizationId: ctx.organization.id,
        contactId: contact.id,
        recordedByUserId: ctx.user.id,
        consentType: parsed.data.consentType,
        channel: parsed.data.channel,
        purpose: parsed.data.purpose,
        status: "granted",
        consentSource: parsed.data.consentSource,
        consentTextVersion: parsed.data.consentTextVersion,
        grantedAt,
        withdrawnAt: null,
        createdAt: now,
      })
      .returning();

    const record = rows[0]!;
    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "consent_granted",
      resourceType: "consent_record",
      resourceId: record.id,
      metadata: {
        contactId: contact.id,
        consentType: record.consentType,
        channel: record.channel,
        consentSource: record.consentSource,
        consentTextVersion: record.consentTextVersion,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "consent.granted",
      aggregateType: "consent_record",
      aggregateId: record.id,
      payload: {
        consentId: record.id,
        contactId: contact.id,
        consentType: record.consentType,
        channel: record.channel,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return record;
  });
}

export async function withdrawContactConsent(
  ctx: AuthorizedRequestContext,
  contactId: string,
  rawBody: unknown,
  db: Database = getDb()
): Promise<ConsentRecord> {
  const idParsed = z.string().uuid().safeParse(contactId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid contact ID");
  }
  const parsed = withdrawConsentSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const now = new Date();
  const withdrawnAt = parsed.data.withdrawnAt ?? now;
  if (withdrawnAt.getTime() > now.getTime() + 60_000) {
    throw new ValidationError("withdrawnAt cannot be in the future");
  }

  return db.transaction(async (tx) => {
    const contact = await findContactById(
      tx,
      ctx.organization.id,
      idParsed.data
    );
    if (!contact) {
      throw new NotFoundError("Contact not found in organization");
    }

    const rows = await tx
      .insert(consentRecords)
      .values({
        organizationId: ctx.organization.id,
        contactId: contact.id,
        recordedByUserId: ctx.user.id,
        consentType: parsed.data.consentType,
        channel: parsed.data.channel,
        purpose: parsed.data.purpose,
        status: "withdrawn",
        consentSource: parsed.data.consentSource,
        consentTextVersion: parsed.data.consentTextVersion,
        grantedAt: null,
        withdrawnAt,
        createdAt: now,
      })
      .returning();

    const record = rows[0]!;
    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "consent_withdrawn",
      resourceType: "consent_record",
      resourceId: record.id,
      metadata: {
        contactId: contact.id,
        consentType: record.consentType,
        channel: record.channel,
        consentSource: record.consentSource,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "consent.withdrawn",
      aggregateType: "consent_record",
      aggregateId: record.id,
      payload: {
        consentId: record.id,
        contactId: contact.id,
        consentType: record.consentType,
        channel: record.channel,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return record;
  });
}

export async function listContactConsents(
  ctx: AuthorizedRequestContext,
  contactId: string,
  rawQuery: unknown,
  db: Database = getDb()
): Promise<PaginatedResult<ConsentRecord>> {
  const idParsed = z.string().uuid().safeParse(contactId);
  if (!idParsed.success) {
    throw new ValidationError("Invalid contact ID");
  }
  const contact = await findContactById(
    db,
    ctx.organization.id,
    idParsed.data
  );
  if (!contact) {
    throw new NotFoundError("Contact not found in organization");
  }

  const parsed = listConsentsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const { items, total } = await listContactConsentHistoryPaginated(
    db,
    ctx.organization.id,
    contact.id,
    parsed.data
  );
  return {
    data: items,
    pagination: buildPaginationMeta(parsed.data.page, parsed.data.limit, total),
  };
}

export async function getEffectiveContactConsent(
  db: Database,
  organizationId: string,
  contactId: string,
  consentType: ConsentType,
  channel: ConsentChannel,
  purpose?: string
): Promise<EffectiveConsentEvaluation> {
  const records = await findContactConsentRecords(
    db,
    organizationId,
    contactId,
    consentType,
    channel
  );
  return evaluateEffectiveConsent(records, {
    consentType,
    channel,
    purpose,
  });
}

