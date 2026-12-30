import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import {
  credentialEvidence,
  credentials,
  credentialVersions,
} from "@/db/schema/trust";
import {
  sanitizeFilename,
  validateUploadedFile,
} from "@/lib/file-validation";
import { buildPaginationMeta, type PaginatedResult } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { computeBrandContentHash } from "@/modules/brand-passport/brand-passport.repository";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { getDocumentStorage } from "@/modules/knowledge/storage/storage.registry";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";
import {
  createCredentialSchema,
  credentialRejectSchema,
  credentialReviewActionSchema,
  credentialRevokeSchema,
  listCredentialsQuerySchema,
  updateCredentialDraftSchema,
} from "./credential.schemas";

export type CredentialRecord = typeof credentials.$inferSelect;
export type CredentialVersionRecord = typeof credentialVersions.$inferSelect;
export type CredentialEvidenceRecord = typeof credentialEvidence.$inferSelect;

const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Evaluates effective credential eligibility using a controlled clock.
 * Expired or revoked credentials are never eligible even if a background job
 * has not yet transitioned `lifecycleStatus`.
 */
export function isCredentialCurrentlyEligible(
  cred: CredentialRecord,
  approvedVersion: CredentialVersionRecord | null,
  now: Date = new Date()
): boolean {
  if (!approvedVersion || approvedVersion.status !== "approved") return false;
  if (cred.lifecycleStatus !== "active") return false;
  if (
    cred.verificationStatus !== "internally_approved" &&
    cred.verificationStatus !== "independently_verified"
  ) {
    return false;
  }
  if (cred.revokedAt || cred.archivedAt) return false;
  if (
    approvedVersion.expiresAt &&
    approvedVersion.expiresAt.getTime() <= now.getTime()
  ) {
    return false;
  }
  return true;
}

export async function createCredential(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = createCredentialSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalById(tx, ctx.organization.id, profId);
    if (!prof || prof.status === "archived") {
      throw new NotFoundError("Professional not found");
    }
    assertCanManageProfessional(ctx, prof);

    const now = new Date();
    const [cred] = await tx
      .insert(credentials)
      .values({
        organizationId: ctx.organization.id,
        professionalId: prof.id,
        credentialType: parsed.data.credentialType,
        lifecycleStatus: "draft",
        verificationStatus: "self_reported",
        publicVisibility: parsed.data.publicVisibility,
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const contentHash = computeBrandContentHash({
      schemaVersion: 1,
      profileData: {
        credentialType: parsed.data.credentialType,
        credentialIdentifier: parsed.data.credentialIdentifier,
        issuingAuthority: parsed.data.issuingAuthority,
        title: parsed.data.title,
        holderName: parsed.data.holderName,
        issuedAt: parsed.data.issuedAt?.toISOString() ?? null,
        expiresAt: parsed.data.expiresAt?.toISOString() ?? null,
      },
      brandPreferences: {},
      communicationPreferences: {},
    });

    const [version] = await tx
      .insert(credentialVersions)
      .values({
        organizationId: ctx.organization.id,
        credentialId: cred!.id,
        versionNumber: 1,
        revision: 1,
        status: "draft",
        credentialIdentifier: parsed.data.credentialIdentifier,
        issuingAuthority: parsed.data.issuingAuthority,
        title: parsed.data.title,
        holderName: parsed.data.holderName,
        issuedAt: parsed.data.issuedAt ?? null,
        expiresAt: parsed.data.expiresAt ?? null,
        contentHash,
        createdBy: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const [updatedCred] = await tx
      .update(credentials)
      .set({ currentDraftVersionId: version!.id, updatedAt: now })
      .where(eq(credentials.id, cred!.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "credential_created",
      resourceType: "credential",
      resourceId: cred!.id,
      metadata: {
        professionalId: prof.id,
        credentialType: cred!.credentialType,
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "credential.created",
      aggregateType: "credential",
      aggregateId: cred!.id,
      payload: {
        credentialId: cred!.id,
        professionalId: prof.id,
        credentialType: cred!.credentialType,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return { credential: updatedCred!, currentDraftVersion: version! };
  });
}

export async function listCredentials(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawQuery: unknown,
  db: Database = getDb()
): Promise<PaginatedResult<CredentialRecord>> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = listCredentialsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const whereClause = and(
    eq(credentials.organizationId, ctx.organization.id),
    eq(credentials.professionalId, profId)
  );
  const offset = (parsed.data.page - 1) * parsed.data.limit;
  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(credentials)
      .where(whereClause)
      .orderBy(desc(credentials.createdAt))
      .limit(parsed.data.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(credentials)
      .where(whereClause),
  ]);

  return {
    data: items,
    pagination: buildPaginationMeta(
      parsed.data.page,
      parsed.data.limit,
      countRows[0]?.count ?? 0
    ),
  };
}

export async function getCredentialDetail(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCredentialId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const credId = z.string().uuid().parse(rawCredentialId);

  const [cred] = await db
    .select()
    .from(credentials)
    .where(
      and(
        eq(credentials.organizationId, ctx.organization.id),
        eq(credentials.professionalId, profId),
        eq(credentials.id, credId)
      )
    )
    .limit(1);
  if (!cred) {
    throw new NotFoundError("Credential not found");
  }

  const versions = await db
    .select()
    .from(credentialVersions)
    .where(
      and(
        eq(credentialVersions.organizationId, ctx.organization.id),
        eq(credentialVersions.credentialId, cred.id)
      )
    )
    .orderBy(desc(credentialVersions.versionNumber));

  return { credential: cred, versions };
}

export async function updateCredentialDraft(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCredentialId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const credId = z.string().uuid().parse(rawCredentialId);
  const parsed = updateCredentialDraftSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalById(tx, ctx.organization.id, profId);
    if (!prof || prof.status === "archived") {
      throw new NotFoundError("Professional not found");
    }
    assertCanManageProfessional(ctx, prof);

    const [cred] = await tx
      .select()
      .from(credentials)
      .where(
        and(
          eq(credentials.organizationId, ctx.organization.id),
          eq(credentials.professionalId, prof.id),
          eq(credentials.id, credId)
        )
      )
      .for("update")
      .limit(1);
    if (!cred || !cred.currentDraftVersionId) {
      throw new NotFoundError("No active draft credential version found");
    }
    if (cred.lifecycleStatus === "revoked" || cred.lifecycleStatus === "archived") {
      throw new UnprocessableEntityError(
        `Cannot edit a ${cred.lifecycleStatus} credential`
      );
    }

    const [draft] = await tx
      .select()
      .from(credentialVersions)
      .where(eq(credentialVersions.id, cred.currentDraftVersionId))
      .for("update")
      .limit(1);
    if (!draft || draft.status !== "draft") {
      throw new UnprocessableEntityError("Current version is not an editable draft");
    }
    if (
      parsed.data.expectedRevision !== undefined &&
      draft.revision !== parsed.data.expectedRevision
    ) {
      throw new ConflictError("Credential draft modified concurrently");
    }

    const nextId = parsed.data.credentialIdentifier ?? draft.credentialIdentifier;
    const nextAuth = parsed.data.issuingAuthority ?? draft.issuingAuthority;
    const nextTitle = parsed.data.title ?? draft.title;
    const nextHolder = parsed.data.holderName ?? draft.holderName;
    const nextIssued =
      parsed.data.issuedAt !== undefined ? parsed.data.issuedAt : draft.issuedAt;
    const nextExpires =
      parsed.data.expiresAt !== undefined
        ? parsed.data.expiresAt
        : draft.expiresAt;

    const contentHash = computeBrandContentHash({
      schemaVersion: 1,
      profileData: {
        credentialType: cred.credentialType,
        credentialIdentifier: nextId,
        issuingAuthority: nextAuth,
        title: nextTitle,
        holderName: nextHolder,
        issuedAt: nextIssued?.toISOString() ?? null,
        expiresAt: nextExpires?.toISOString() ?? null,
      },
      brandPreferences: {},
      communicationPreferences: {},
    });

    const now = new Date();
    const [updated] = await tx
      .update(credentialVersions)
      .set({
        credentialIdentifier: nextId,
        issuingAuthority: nextAuth,
        title: nextTitle,
        holderName: nextHolder,
        issuedAt: nextIssued,
        expiresAt: nextExpires,
        revision: draft.revision + 1,
        contentHash,
        updatedAt: now,
      })
      .where(eq(credentialVersions.id, draft.id))
      .returning();

    if (parsed.data.publicVisibility !== undefined) {
      await tx
        .update(credentials)
        .set({ publicVisibility: parsed.data.publicVisibility, updatedAt: now })
        .where(eq(credentials.id, cred.id));
    }

    return updated!;
  });
}

export async function submitCredentialForReview(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCredentialId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const credId = z.string().uuid().parse(rawCredentialId);
  const parsed = z
    .object({ versionId: z.string().uuid() })
    .strict()
    .safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError("Valid versionId is required");
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalById(tx, ctx.organization.id, profId);
    if (!prof || prof.status === "archived" || prof.status === "suspended") {
      throw new UnprocessableEntityError("Professional is not eligible for credential submission");
    }
    assertCanManageProfessional(ctx, prof);

    const [cred] = await tx
      .select()
      .from(credentials)
      .where(
        and(
          eq(credentials.organizationId, ctx.organization.id),
          eq(credentials.professionalId, prof.id),
          eq(credentials.id, credId)
        )
      )
      .for("update")
      .limit(1);
    if (!cred || cred.lifecycleStatus === "revoked" || cred.lifecycleStatus === "archived") {
      throw new NotFoundError("Credential not found or ineligible");
    }

    const [version] = await tx
      .select()
      .from(credentialVersions)
      .where(
        and(
          eq(credentialVersions.credentialId, cred.id),
          eq(credentialVersions.id, parsed.data.versionId)
        )
      )
      .for("update")
      .limit(1);
    if (!version || version.status !== "draft") {
      throw new UnprocessableEntityError("Only draft credential versions can be submitted");
    }

    const now = new Date();
    const [submitted] = await tx
      .update(credentialVersions)
      .set({
        status: "submitted",
        submittedBy: ctx.user.id,
        submittedAt: now,
        updatedAt: now,
      })
      .where(eq(credentialVersions.id, version.id))
      .returning();

    await tx
      .update(credentials)
      .set({
        lifecycleStatus: "submitted",
        verificationStatus: "submitted",
        updatedAt: now,
      })
      .where(eq(credentials.id, cred.id));

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "credential_submitted",
      resourceType: "credential",
      resourceId: cred.id,
      metadata: { versionId: submitted!.id, versionNumber: submitted!.versionNumber },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "credential.submitted",
      aggregateType: "credential",
      aggregateId: cred.id,
      payload: {
        credentialId: cred.id,
        professionalId: prof.id,
        versionId: submitted!.id,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return submitted!;
  });
}

export async function approveCredentialInternally(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCredentialId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const credId = z.string().uuid().parse(rawCredentialId);
  const parsed = credentialReviewActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const prof = await findProfessionalById(tx, ctx.organization.id, profId);
    if (!prof || prof.status === "archived" || prof.status === "suspended") {
      throw new UnprocessableEntityError("Professional is not eligible");
    }

    const [cred] = await tx
      .select()
      .from(credentials)
      .where(
        and(
          eq(credentials.organizationId, ctx.organization.id),
          eq(credentials.professionalId, prof.id),
          eq(credentials.id, credId)
        )
      )
      .for("update")
      .limit(1);
    if (!cred || cred.lifecycleStatus === "revoked" || cred.lifecycleStatus === "archived") {
      throw new NotFoundError("Credential not found or revoked");
    }

    const [version] = await tx
      .select()
      .from(credentialVersions)
      .where(
        and(
          eq(credentialVersions.credentialId, cred.id),
          eq(credentialVersions.id, parsed.data.versionId)
        )
      )
      .for("update")
      .limit(1);
    if (!version || version.status !== "submitted") {
      throw new UnprocessableEntityError("Only submitted credential versions can be approved");
    }

    // Strict non-self-verification rule (never inherits R1 single-member self-review!)
    if (version.submittedBy === ctx.user.id || prof.userId === ctx.user.id) {
      throw new ForbiddenError(
        "Credential holders or submitters cannot approve or verify their own credentials"
      );
    }

    const now = new Date();
    if (version.expiresAt && version.expiresAt.getTime() <= now.getTime()) {
      throw new UnprocessableEntityError("Cannot approve an already expired credential");
    }

    if (cred.approvedVersionId && cred.approvedVersionId !== version.id) {
      await tx
        .update(credentialVersions)
        .set({ status: "superseded", updatedAt: now })
        .where(eq(credentialVersions.id, cred.approvedVersionId));
    }

    const [approved] = await tx
      .update(credentialVersions)
      .set({
        status: "approved",
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason ?? null,
        verificationMethod: "internal_document_review",
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(credentialVersions.id, version.id))
      .returning();

    await tx
      .update(credentials)
      .set({
        approvedVersionId: approved!.id,
        currentDraftVersionId: null,
        lifecycleStatus: "active",
        verificationStatus: "internally_approved",
        updatedAt: now,
      })
      .where(eq(credentials.id, cred.id));

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "credential_approved",
      resourceType: "credential",
      resourceId: cred.id,
      metadata: {
        versionId: approved!.id,
        verificationStatus: "internally_approved",
      },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "credential.approved",
      aggregateType: "credential",
      aggregateId: cred.id,
      payload: {
        credentialId: cred.id,
        professionalId: prof.id,
        versionId: approved!.id,
      },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return approved!;
  });
}

export async function rejectCredential(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCredentialId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const credId = z.string().uuid().parse(rawCredentialId);
  const parsed = credentialRejectSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [cred] = await tx
      .select()
      .from(credentials)
      .where(
        and(
          eq(credentials.organizationId, ctx.organization.id),
          eq(credentials.professionalId, profId),
          eq(credentials.id, credId)
        )
      )
      .for("update")
      .limit(1);
    if (!cred) {
      throw new NotFoundError("Credential not found");
    }

    const [version] = await tx
      .select()
      .from(credentialVersions)
      .where(
        and(
          eq(credentialVersions.credentialId, cred.id),
          eq(credentialVersions.id, parsed.data.versionId)
        )
      )
      .for("update")
      .limit(1);
    if (!version || version.status !== "submitted") {
      throw new UnprocessableEntityError("Only submitted versions can be rejected");
    }

    const now = new Date();
    const [rejected] = await tx
      .update(credentialVersions)
      .set({
        status: "rejected",
        reviewedBy: ctx.user.id,
        reviewReason: parsed.data.reason,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(credentialVersions.id, version.id))
      .returning();

    if (!cred.approvedVersionId) {
      await tx
        .update(credentials)
        .set({
          lifecycleStatus: "rejected",
          verificationStatus: "rejected",
          updatedAt: now,
        })
        .where(eq(credentials.id, cred.id));
    }

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "credential_rejected",
      resourceType: "credential",
      resourceId: cred.id,
      metadata: { versionId: rejected!.id },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "credential.rejected",
      aggregateType: "credential",
      aggregateId: cred.id,
      payload: { credentialId: cred.id, professionalId: profId },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return rejected!;
  });
}

export async function revokeCredential(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCredentialId: string,
  rawBody: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const credId = z.string().uuid().parse(rawCredentialId);
  const parsed = credentialRevokeSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [cred] = await tx
      .select()
      .from(credentials)
      .where(
        and(
          eq(credentials.organizationId, ctx.organization.id),
          eq(credentials.professionalId, profId),
          eq(credentials.id, credId)
        )
      )
      .for("update")
      .limit(1);
    if (!cred) {
      throw new NotFoundError("Credential not found");
    }
    if (cred.lifecycleStatus === "revoked") {
      return cred;
    }

    const now = new Date();
    const [revoked] = await tx
      .update(credentials)
      .set({
        lifecycleStatus: "revoked",
        verificationStatus: "revoked",
        revokedAt: now,
        revocationReason: parsed.data.reason,
        updatedAt: now,
      })
      .where(eq(credentials.id, cred.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "credential_revoked",
      resourceType: "credential",
      resourceId: cred.id,
      metadata: { reason: parsed.data.reason },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "credential.revoked",
      aggregateType: "credential",
      aggregateId: cred.id,
      payload: { credentialId: cred.id, professionalId: profId },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "professional.trust_context_changed",
      aggregateType: "professional",
      aggregateId: profId,
      payload: { professionalId: profId, reason: "credential_revoked" },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return revoked!;
  });
}

export async function archiveCredential(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCredentialId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const credId = z.string().uuid().parse(rawCredentialId);

  return withTenantContext(db, ctx.organization.id, async (tx) => {
    const [cred] = await tx
      .select()
      .from(credentials)
      .where(
        and(
          eq(credentials.organizationId, ctx.organization.id),
          eq(credentials.professionalId, profId),
          eq(credentials.id, credId)
        )
      )
      .for("update")
      .limit(1);
    if (!cred) {
      throw new NotFoundError("Credential not found");
    }

    const now = new Date();
    const [archived] = await tx
      .update(credentials)
      .set({
        lifecycleStatus: "archived",
        archivedAt: now,
        updatedAt: now,
      })
      .where(eq(credentials.id, cred.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "credential_archived",
      resourceType: "credential",
      resourceId: cred.id,
      metadata: {},
    });

    return archived!;
  });
}

export async function uploadCredentialEvidence(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCredentialId: string,
  input: {
    buffer: Buffer;
    filename: string;
    declaredMimeType?: string;
  },
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const credId = z.string().uuid().parse(rawCredentialId);

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);

  const [cred] = await db
    .select()
    .from(credentials)
    .where(
      and(
        eq(credentials.organizationId, ctx.organization.id),
        eq(credentials.professionalId, prof.id),
        eq(credentials.id, credId)
      )
    )
    .limit(1);
  if (!cred) {
    throw new NotFoundError("Credential not found");
  }

  const validated = validateUploadedFile(input.buffer, {
    allowedMimes: ["application/pdf", "image/png", "image/jpeg", "image/webp"],
    maxBytes: MAX_EVIDENCE_BYTES,
    declaredMimeType: input.declaredMimeType,
  });

  const storage = getDocumentStorage();
  const storageKey = await storage.save({
    organizationId: ctx.organization.id,
    documentId: cred.id,
    version: 1,
    extension: validated.extension,
    content: input.buffer,
  });

  try {
    return await withTenantContext(db, ctx.organization.id, async (tx) => {
      const [record] = await tx
        .insert(credentialEvidence)
        .values({
          organizationId: ctx.organization.id,
          professionalId: prof.id,
          credentialId: cred.id,
          storageProvider: process.env.DOCUMENT_STORAGE_PROVIDER || "local",
          storageKey,
          originalFilename: sanitizeFilename(input.filename),
          mimeType: validated.mimeType,
          fileSize: validated.fileSize,
          sha256Hash: validated.sha256Hash,
          status: "attached",
          uploadedBy: ctx.user.id,
          uploadedAt: new Date(),
        })
        .returning();

      await recordAuditLog(tx, {
        organizationId: ctx.organization.id,
        actorUserId: ctx.user.id,
        action: "credential_evidence_uploaded",
        resourceType: "credential_evidence",
        resourceId: record!.id,
        metadata: {
          credentialId: cred.id,
          mimeType: validated.mimeType,
          fileSize: validated.fileSize,
        },
      });

      return {
        id: record!.id,
        credentialId: record!.credentialId,
        originalFilename: record!.originalFilename,
        mimeType: record!.mimeType,
        fileSize: record!.fileSize,
        sha256Hash: record!.sha256Hash,
        status: record!.status,
        uploadedAt: record!.uploadedAt,
      };
    });
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
}

export async function listCredentialEvidenceMetadata(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawCredentialId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const credId = z.string().uuid().parse(rawCredentialId);

  return db
    .select({
      id: credentialEvidence.id,
      credentialId: credentialEvidence.credentialId,
      originalFilename: credentialEvidence.originalFilename,
      mimeType: credentialEvidence.mimeType,
      fileSize: credentialEvidence.fileSize,
      sha256Hash: credentialEvidence.sha256Hash,
      status: credentialEvidence.status,
      uploadedAt: credentialEvidence.uploadedAt,
    })
    .from(credentialEvidence)
    .where(
      and(
        eq(credentialEvidence.organizationId, ctx.organization.id),
        eq(credentialEvidence.professionalId, profId),
        eq(credentialEvidence.credentialId, credId)
      )
    )
    .orderBy(desc(credentialEvidence.uploadedAt));
}

