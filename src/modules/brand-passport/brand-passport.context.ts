import { getDb, type Database } from "@/db";
import {
  NotFoundError,
  UnprocessableEntityError,
} from "@/modules/authorization/authorization.errors";
import { findOrganizationById } from "@/modules/organizations/organization.repository";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import {
  toPublicBrandProjection,
  type PublicBrandProjection,
} from "./brand-passport.projection";
import {
  findBrandPassportByProfessionalId,
  findBrandVersionById,
} from "./brand-passport.repository";

export interface ApprovedBrandContext {
  organizationId: string;
  professionalId: string;
  brandPassportId: string;
  brandPassportVersionId: string;
  versionNumber: number;
  schemaVersion: number;
  approvedAt: Date;
  contentHash: string;
  brand: PublicBrandProjection;
}

/**
 * Retrieves the currently approved Brand Passport context for downstream
 * modules (AI Brand Twin, Trust Page, Digital Card, Templates).
 * Strictly refuses to fall back to unapproved drafts.
 */
export async function getApprovedBrandContext(
  organizationId: string,
  professionalId: string,
  db: Database = getDb()
): Promise<ApprovedBrandContext> {
  const org = await findOrganizationById(db, organizationId);
  if (!org || org.status !== "active") {
    throw new NotFoundError("Active organization not found");
  }

  const professional = await findProfessionalById(
    db,
    organizationId,
    professionalId
  );
  if (!professional) {
    throw new NotFoundError("Professional not found");
  }
  if (professional.status === "archived" || professional.status === "suspended") {
    throw new UnprocessableEntityError(
      `Approved brand context unavailable for ${professional.status} professional`
    );
  }

  const passport = await findBrandPassportByProfessionalId(
    db,
    organizationId,
    professionalId
  );
  if (!passport || !passport.approvedVersionId) {
    throw new UnprocessableEntityError(
      "No approved Brand Passport version exists for this professional"
    );
  }

  const approvedVersion = await findBrandVersionById(
    db,
    organizationId,
    passport.id,
    passport.approvedVersionId
  );
  if (!approvedVersion || approvedVersion.status !== "approved") {
    throw new UnprocessableEntityError(
      "Approved Brand Passport version is unavailable"
    );
  }

  return {
    organizationId,
    professionalId,
    brandPassportId: passport.id,
    brandPassportVersionId: approvedVersion.id,
    versionNumber: approvedVersion.versionNumber,
    schemaVersion: approvedVersion.schemaVersion,
    approvedAt: approvedVersion.reviewedAt ?? approvedVersion.updatedAt,
    contentHash: approvedVersion.contentHash,
    brand: toPublicBrandProjection(professional, approvedVersion),
  };
}

