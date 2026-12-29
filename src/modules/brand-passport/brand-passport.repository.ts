import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import {
  brandPassports,
  brandPassportVersions,
} from "@/db/schema/brand-passport";
import type { DbExecutor } from "@/modules/audit/audit.service";

export type BrandPassportRecord = typeof brandPassports.$inferSelect;
export type BrandPassportVersionRecord =
  typeof brandPassportVersions.$inferSelect;

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        sorted[key] = canonicalize(v);
      }
    }
    return sorted;
  }
  return value;
}

export function computeBrandContentHash(input: {
  schemaVersion: number;
  profileData: Record<string, unknown>;
  brandPreferences: Record<string, unknown>;
  communicationPreferences: Record<string, unknown>;
}): string {
  const payload = JSON.stringify(canonicalize(input));
  return createHash("sha256").update(payload).digest("hex");
}

export async function findBrandPassportByProfessionalId(
  executor: DbExecutor,
  organizationId: string,
  professionalId: string
): Promise<BrandPassportRecord | null> {
  const rows = await executor
    .select()
    .from(brandPassports)
    .where(
      and(
        eq(brandPassports.organizationId, organizationId),
        eq(brandPassports.professionalId, professionalId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function findBrandPassportByProfessionalIdForUpdate(
  executor: DbExecutor,
  organizationId: string,
  professionalId: string
): Promise<BrandPassportRecord | null> {
  const rows = await executor
    .select()
    .from(brandPassports)
    .where(
      and(
        eq(brandPassports.organizationId, organizationId),
        eq(brandPassports.professionalId, professionalId)
      )
    )
    .for("update")
    .limit(1);
  return rows[0] ?? null;
}

export async function findBrandVersionById(
  executor: DbExecutor,
  organizationId: string,
  brandPassportId: string,
  versionId: string
): Promise<BrandPassportVersionRecord | null> {
  const rows = await executor
    .select()
    .from(brandPassportVersions)
    .where(
      and(
        eq(brandPassportVersions.organizationId, organizationId),
        eq(brandPassportVersions.brandPassportId, brandPassportId),
        eq(brandPassportVersions.id, versionId)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function findBrandVersionByIdForUpdate(
  executor: DbExecutor,
  organizationId: string,
  brandPassportId: string,
  versionId: string
): Promise<BrandPassportVersionRecord | null> {
  const rows = await executor
    .select()
    .from(brandPassportVersions)
    .where(
      and(
        eq(brandPassportVersions.organizationId, organizationId),
        eq(brandPassportVersions.brandPassportId, brandPassportId),
        eq(brandPassportVersions.id, versionId)
      )
    )
    .for("update")
    .limit(1);
  return rows[0] ?? null;
}

export async function getNextBrandVersionNumber(
  executor: DbExecutor,
  brandPassportId: string
): Promise<number> {
  const rows = await executor
    .select({
      maxVer: sql<number>`COALESCE(MAX(${brandPassportVersions.versionNumber}), 0)::int`,
    })
    .from(brandPassportVersions)
    .where(eq(brandPassportVersions.brandPassportId, brandPassportId));
  return (rows[0]?.maxVer ?? 0) + 1;
}

export async function listBrandVersionsPaginated(
  db: Database,
  organizationId: string,
  brandPassportId: string,
  page: number,
  limit: number
): Promise<{ items: BrandPassportVersionRecord[]; total: number }> {
  const whereClause = and(
    eq(brandPassportVersions.organizationId, organizationId),
    eq(brandPassportVersions.brandPassportId, brandPassportId)
  );
  const offset = (page - 1) * limit;

  const [items, countRows] = await Promise.all([
    db
      .select()
      .from(brandPassportVersions)
      .where(whereClause)
      .orderBy(desc(brandPassportVersions.versionNumber))
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(brandPassportVersions)
      .where(whereClause),
  ]);

  return {
    items,
    total: countRows[0]?.count ?? 0,
  };
}

