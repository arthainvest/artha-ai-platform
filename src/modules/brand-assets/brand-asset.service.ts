import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { withTenantContext } from "@/db/rls";
import { brandAssetTypeEnum } from "@/db/schema/enums";
import { brandAssets } from "@/db/schema/trust";
import {
  sanitizeFilename,
  validateUploadedFile,
  type SupportedUploadMime,
} from "@/lib/file-validation";
import { buildPaginationMeta, paginationQuerySchema } from "@/lib/pagination";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import { publishDomainEvent } from "@/modules/events/event.publisher";
import { getDocumentStorage } from "@/modules/knowledge/storage/storage.registry";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { assertCanManageProfessional } from "@/modules/professionals/professional.service";

export type BrandAssetRecord = typeof brandAssets.$inferSelect;
export type BrandAssetType = (typeof brandAssetTypeEnum.enumValues)[number];

export interface SafeBrandAssetDto {
  id: string;
  organizationId: string;
  professionalId: string;
  assetType: BrandAssetType;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  sha256Hash: string;
  widthPx: number | null;
  heightPx: number | null;
  altText: string | null;
  status: BrandAssetRecord["status"];
  publicEligible: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function toSafeBrandAssetDto(row: BrandAssetRecord): SafeBrandAssetDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    professionalId: row.professionalId,
    assetType: row.assetType,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    sha256Hash: row.sha256Hash,
    widthPx: row.widthPx,
    heightPx: row.heightPx,
    altText: row.altText,
    status: row.status,
    publicEligible: row.publicEligible,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const MAX_ASSET_BYTES = 5 * 1024 * 1024;

export async function uploadBrandAsset(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  input: {
    assetType: BrandAssetType;
    altText?: string | null;
    buffer: Buffer;
    filename: string;
    declaredMimeType?: string;
  },
  db: Database = getDb()
): Promise<SafeBrandAssetDto> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const typeParsed = z.enum(brandAssetTypeEnum.enumValues).safeParse(input.assetType);
  if (!typeParsed.success) {
    throw new ValidationError("Invalid brand asset type");
  }

  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof || prof.status === "archived") {
    throw new NotFoundError("Professional not found");
  }
  assertCanManageProfessional(ctx, prof);

  const allowedMimes: SupportedUploadMime[] =
    typeParsed.data === "brand_guideline_pdf"
      ? ["application/pdf"]
      : ["image/png", "image/jpeg", "image/webp"];

  const validated = validateUploadedFile(input.buffer, {
    allowedMimes,
    maxBytes: MAX_ASSET_BYTES,
    declaredMimeType: input.declaredMimeType,
  });

  const storage = getDocumentStorage();
  const storageKey = await storage.save({
    organizationId: ctx.organization.id,
    documentId: `asset-${prof.id}`,
    version: 1,
    extension: validated.extension,
    content: input.buffer,
  });

  try {
    const created = await withTenantContext(db, ctx.organization.id, async (tx) => {
      const now = new Date();
      const [row] = await tx
        .insert(brandAssets)
        .values({
          organizationId: ctx.organization.id,
          professionalId: prof.id,
          assetType: typeParsed.data,
          storageProvider: process.env.DOCUMENT_STORAGE_PROVIDER || "local",
          storageKey,
          originalFilename: sanitizeFilename(input.filename),
          mimeType: validated.mimeType,
          fileSize: validated.fileSize,
          sha256Hash: validated.sha256Hash,
          widthPx: validated.widthPx,
          heightPx: validated.heightPx,
          altText: input.altText?.trim().slice(0, 200) ?? null,
          status: "uploaded",
          publicEligible: false,
          createdBy: ctx.user.id,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await recordAuditLog(tx, {
        organizationId: ctx.organization.id,
        actorUserId: ctx.user.id,
        action: "brand_asset_uploaded",
        resourceType: "brand_asset",
        resourceId: row!.id,
        metadata: {
          professionalId: prof.id,
          assetType: row!.assetType,
          mimeType: row!.mimeType,
        },
      });

      await publishDomainEvent(tx, {
        organizationId: ctx.organization.id,
        eventType: "brand_asset.created",
        aggregateType: "brand_asset",
        aggregateId: row!.id,
        payload: {
          assetId: row!.id,
          professionalId: prof.id,
          assetType: row!.assetType,
        },
        actorType: "user",
        actorUserId: ctx.user.id,
        origin: "api",
      });

      return row!;
    });

    return toSafeBrandAssetDto(created);
  } catch (error) {
    await storage.delete(storageKey).catch(() => undefined);
    throw error;
  }
}

export async function listBrandAssets(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawQuery: unknown,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const parsed = paginationQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => i.message).join("; ")
    );
  }

  const whereClause = and(
    eq(brandAssets.organizationId, ctx.organization.id),
    eq(brandAssets.professionalId, profId)
  );
  const offset = (parsed.data.page - 1) * parsed.data.limit;
  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(brandAssets)
      .where(whereClause)
      .orderBy(desc(brandAssets.createdAt))
      .limit(parsed.data.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(brandAssets)
      .where(whereClause),
  ]);

  return {
    data: items.map(toSafeBrandAssetDto),
    pagination: buildPaginationMeta(
      parsed.data.page,
      parsed.data.limit,
      countRows[0]?.count ?? 0
    ),
  };
}

export async function approveBrandAssetPublicEligibility(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawAssetId: string,
  db: Database = getDb()
): Promise<SafeBrandAssetDto> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const assetId = z.string().uuid().parse(rawAssetId);

  const updated = await withTenantContext(db, ctx.organization.id, async (tx) => {
    const [asset] = await tx
      .select()
      .from(brandAssets)
      .where(
        and(
          eq(brandAssets.organizationId, ctx.organization.id),
          eq(brandAssets.professionalId, profId),
          eq(brandAssets.id, assetId)
        )
      )
      .for("update")
      .limit(1);
    if (!asset || asset.status === "archived" || asset.status === "revoked") {
      throw new UnprocessableEntityError("Brand asset is not eligible for approval");
    }

    const now = new Date();
    const [row] = await tx
      .update(brandAssets)
      .set({
        status: "approved",
        publicEligible: true,
        reviewedBy: ctx.user.id,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(brandAssets.id, asset.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_asset_approved",
      resourceType: "brand_asset",
      resourceId: asset.id,
      metadata: { professionalId: profId },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "brand_asset.approved",
      aggregateType: "brand_asset",
      aggregateId: asset.id,
      payload: { assetId: asset.id, professionalId: profId },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return row!;
  });

  return toSafeBrandAssetDto(updated);
}

export async function revokeBrandAsset(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  rawAssetId: string,
  db: Database = getDb()
): Promise<SafeBrandAssetDto> {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const assetId = z.string().uuid().parse(rawAssetId);

  const updated = await withTenantContext(db, ctx.organization.id, async (tx) => {
    const [asset] = await tx
      .select()
      .from(brandAssets)
      .where(
        and(
          eq(brandAssets.organizationId, ctx.organization.id),
          eq(brandAssets.professionalId, profId),
          eq(brandAssets.id, assetId)
        )
      )
      .for("update")
      .limit(1);
    if (!asset) {
      throw new NotFoundError("Brand asset not found");
    }

    const now = new Date();
    const [row] = await tx
      .update(brandAssets)
      .set({
        status: "revoked",
        publicEligible: false,
        updatedAt: now,
      })
      .where(eq(brandAssets.id, asset.id))
      .returning();

    await recordAuditLog(tx, {
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      action: "brand_asset_revoked",
      resourceType: "brand_asset",
      resourceId: asset.id,
      metadata: { professionalId: profId },
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "brand_asset.revoked",
      aggregateType: "brand_asset",
      aggregateId: asset.id,
      payload: { assetId: asset.id, professionalId: profId },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    await publishDomainEvent(tx, {
      organizationId: ctx.organization.id,
      eventType: "professional.trust_context_changed",
      aggregateType: "professional",
      aggregateId: profId,
      payload: { professionalId: profId, reason: "brand_asset_revoked" },
      actorType: "user",
      actorUserId: ctx.user.id,
      origin: "api",
    });

    return row!;
  });

  return toSafeBrandAssetDto(updated);
}

