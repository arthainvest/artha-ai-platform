import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import {
  approvedBrandFacts,
  brandAssets,
  brandFactVersions,
  credentials,
  credentialVersions,
  testimonials,
} from "@/db/schema/trust";
import type { AuthorizedRequestContext } from "@/modules/authorization/authorization.service";
import {
  getApprovedBrandContext,
  type ApprovedBrandContext,
} from "@/modules/brand-passport/brand-passport.context";
import { findBrandPassportByProfessionalId } from "@/modules/brand-passport/brand-passport.repository";
import { isCredentialCurrentlyEligible } from "@/modules/credentials/credential.service";
import { resolveApplicableDisclosures } from "@/modules/disclosures/disclosure.service";
import { findProfessionalById } from "@/modules/professionals/professional.repository";
import { professionalIdParamSchema } from "@/modules/professionals/professional.schemas";
import { NotFoundError } from "@/modules/authorization/authorization.errors";

export interface TrustedCredentialItem {
  credentialId: string;
  versionId: string;
  credentialType: string;
  credentialIdentifier: string;
  issuingAuthority: string;
  title: string;
  verificationStatus: "internally_approved" | "independently_verified";
  issuedAt: Date | null;
  expiresAt: Date | null;
  publicVisibility: boolean;
}

export interface TrustedDisclosureItem {
  disclosureId: string;
  versionId: string;
  title: string;
  disclosureText: string;
  language: string;
}

export interface TrustedFactItem {
  factId: string;
  versionId: string;
  factType: string;
  isSensitiveClaim: boolean;
  displayValue: string;
  publicVisibility: boolean;
}

export interface TrustedAssetItem {
  assetId: string;
  assetType: string;
  mimeType: string;
  widthPx: number | null;
  heightPx: number | null;
  altText: string | null;
}

export interface TrustedTestimonialItem {
  testimonialId: string;
  testimonialText: string;
  displayAttribution: string;
  source: string;
}

export interface TrustedProfessionalContext {
  schemaVersion: 1;
  effectiveAt: Date;
  contextFingerprint: string;
  brandContext: ApprovedBrandContext;
  credentials: TrustedCredentialItem[];
  disclosures: TrustedDisclosureItem[];
  facts: TrustedFactItem[];
  assets: TrustedAssetItem[];
  testimonials: TrustedTestimonialItem[];
  provenance: {
    brandPassportVersionId: string;
    credentialVersionIds: string[];
    disclosureVersionIds: string[];
    factVersionIds: string[];
    assetIds: string[];
    testimonialIds: string[];
  };
}

/**
 * Assembles the authoritative Trusted Professional Context from approved,
 * non-expired, non-revoked, non-withdrawn records only.
 * Never falls back to drafts and never includes private evidence or storage keys.
 */
export async function getTrustedProfessionalContext(
  organizationId: string,
  professionalId: string,
  options: { now?: Date; db?: Database } = {}
): Promise<TrustedProfessionalContext> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const brandContext = await getApprovedBrandContext(
    organizationId,
    professionalId,
    db
  );

  // 1. Eligible credentials
  const credRows = await db
    .select()
    .from(credentials)
    .where(
      and(
        eq(credentials.organizationId, organizationId),
        eq(credentials.professionalId, professionalId),
        eq(credentials.lifecycleStatus, "active")
      )
    );
  const credVerIds = credRows
    .map((c) => c.approvedVersionId)
    .filter((id): id is string => Boolean(id));

  const credVerMap = new Map<string, typeof credentialVersions.$inferSelect>();
  if (credVerIds.length > 0) {
    const vers = await db
      .select()
      .from(credentialVersions)
      .where(
        and(
          eq(credentialVersions.organizationId, organizationId),
          inArray(credentialVersions.id, credVerIds)
        )
      );
    for (const v of vers) {
      credVerMap.set(v.id, v);
    }
  }

  const eligibleCredentials: TrustedCredentialItem[] = [];
  for (const cred of credRows) {
    const ver = cred.approvedVersionId
      ? (credVerMap.get(cred.approvedVersionId) ?? null)
      : null;
    if (!isCredentialCurrentlyEligible(cred, ver, now) || !ver) {
      continue;
    }
    eligibleCredentials.push({
      credentialId: cred.id,
      versionId: ver.id,
      credentialType: cred.credentialType,
      credentialIdentifier: ver.credentialIdentifier,
      issuingAuthority: ver.issuingAuthority,
      title: ver.title,
      verificationStatus:
        cred.verificationStatus === "independently_verified"
          ? "independently_verified"
          : "internally_approved",
      issuedAt: ver.issuedAt,
      expiresAt: ver.expiresAt,
      publicVisibility: cred.publicVisibility,
    });
  }

  // 2. Applicable approved disclosures
  const discRes = await resolveApplicableDisclosures(
    {
      organizationId,
      professionalId,
      vertical: brandContext.brand.vertical,
      language: brandContext.brand.communicationPreferences.primaryLanguage ?? undefined,
      now,
    },
    db
  );
  const trustedDisclosures: TrustedDisclosureItem[] =
    discRes.applicableDisclosures.map((d) => ({
      disclosureId: d.disclosureId,
      versionId: d.id,
      title: d.title,
      disclosureText: d.disclosureText,
      language: d.language,
    }));

  // 3. Approved active facts
  const factRows = await db
    .select()
    .from(approvedBrandFacts)
    .where(
      and(
        eq(approvedBrandFacts.organizationId, organizationId),
        eq(approvedBrandFacts.professionalId, professionalId),
        eq(approvedBrandFacts.status, "active")
      )
    );
  const factVerIds = factRows
    .map((f) => f.approvedVersionId)
    .filter((id): id is string => Boolean(id));
  const factVerMap = new Map<string, typeof brandFactVersions.$inferSelect>();
  if (factVerIds.length > 0) {
    const vers = await db
      .select()
      .from(brandFactVersions)
      .where(
        and(
          eq(brandFactVersions.organizationId, organizationId),
          inArray(brandFactVersions.id, factVerIds),
          eq(brandFactVersions.status, "approved")
        )
      );
    for (const v of vers) {
      factVerMap.set(v.id, v);
    }
  }

  const trustedFacts: TrustedFactItem[] = [];
  for (const f of factRows) {
    const v = f.approvedVersionId ? factVerMap.get(f.approvedVersionId) : null;
    if (!v) continue;
    if (v.effectiveFrom.getTime() > now.getTime()) continue;
    if (v.effectiveTo && v.effectiveTo.getTime() <= now.getTime()) continue;
    trustedFacts.push({
      factId: f.id,
      versionId: v.id,
      factType: f.factType,
      isSensitiveClaim: f.isSensitiveClaim,
      displayValue: v.displayValue,
      publicVisibility: f.publicVisibility,
    });
  }

  // 4. Approved public-eligible brand assets (no storageKey exposed)
  const assetRows = await db
    .select()
    .from(brandAssets)
    .where(
      and(
        eq(brandAssets.organizationId, organizationId),
        eq(brandAssets.professionalId, professionalId),
        eq(brandAssets.status, "approved"),
        eq(brandAssets.publicEligible, true)
      )
    );
  const trustedAssets: TrustedAssetItem[] = assetRows.map((a) => ({
    assetId: a.id,
    assetType: a.assetType,
    mimeType: a.mimeType,
    widthPx: a.widthPx,
    heightPx: a.heightPx,
    altText: a.altText,
  }));

  // 5. Approved & publicly enabled testimonials only
  const testRows = await db
    .select()
    .from(testimonials)
    .where(
      and(
        eq(testimonials.organizationId, organizationId),
        eq(testimonials.professionalId, professionalId),
        eq(testimonials.status, "approved"),
        eq(testimonials.publicVisibility, true)
      )
    );
  const trustedTestimonials: TrustedTestimonialItem[] = testRows.map((t) => ({
    testimonialId: t.id,
    testimonialText: t.testimonialText,
    displayAttribution: t.displayAttribution,
    source: t.source,
  }));

  const provenance = {
    brandPassportVersionId: brandContext.brandPassportVersionId,
    credentialVersionIds: eligibleCredentials.map((c) => c.versionId).sort(),
    disclosureVersionIds: trustedDisclosures.map((d) => d.versionId).sort(),
    factVersionIds: trustedFacts.map((f) => f.versionId).sort(),
    assetIds: trustedAssets.map((a) => a.assetId).sort(),
    testimonialIds: trustedTestimonials.map((t) => t.testimonialId).sort(),
  };

  const contextFingerprint = createHash("sha256")
    .update(JSON.stringify(provenance))
    .digest("hex");

  return {
    schemaVersion: 1,
    effectiveAt: now,
    contextFingerprint,
    brandContext,
    credentials: eligibleCredentials,
    disclosures: trustedDisclosures,
    facts: trustedFacts,
    assets: trustedAssets,
    testimonials: trustedTestimonials,
    provenance,
  };
}

/**
 * Explicit public Trust Page projection contract for R3.
 * Filters strictly to `publicVisibility === true` items and excludes all
 * private storage keys, review notes, and user IDs.
 */
export function toPublicTrustProjection(ctx: TrustedProfessionalContext) {
  return {
    brand: ctx.brandContext.brand,
    credentials: ctx.credentials.filter((c) => c.publicVisibility),
    disclosures: ctx.disclosures,
    facts: ctx.facts.filter((f) => f.publicVisibility),
    assets: ctx.assets,
    testimonials: ctx.testimonials,
    provenanceFingerprint: ctx.contextFingerprint,
  };
}

export async function getProfessionalTrustReadiness(
  ctx: AuthorizedRequestContext,
  rawProfessionalId: string,
  db: Database = getDb()
) {
  const profId = professionalIdParamSchema.parse(rawProfessionalId);
  const prof = await findProfessionalById(db, ctx.organization.id, profId);
  if (!prof) {
    throw new NotFoundError("Professional not found");
  }

  const passport = await findBrandPassportByProfessionalId(
    db,
    ctx.organization.id,
    prof.id
  );
  const credRows = await db
    .select()
    .from(credentials)
    .where(
      and(
        eq(credentials.organizationId, ctx.organization.id),
        eq(credentials.professionalId, prof.id)
      )
    );
  const discRes = await resolveApplicableDisclosures(
    {
      organizationId: ctx.organization.id,
      professionalId: prof.id,
      vertical: prof.vertical,
    },
    db
  );
  const factRows = await db
    .select({ id: approvedBrandFacts.id })
    .from(approvedBrandFacts)
    .where(
      and(
        eq(approvedBrandFacts.organizationId, ctx.organization.id),
        eq(approvedBrandFacts.professionalId, prof.id),
        eq(approvedBrandFacts.status, "active")
      )
    );
  const assetRows = await db
    .select({ assetType: brandAssets.assetType })
    .from(brandAssets)
    .where(
      and(
        eq(brandAssets.organizationId, ctx.organization.id),
        eq(brandAssets.professionalId, prof.id),
        eq(brandAssets.status, "approved"),
        eq(brandAssets.publicEligible, true)
      )
    );

  const brandPassportApproved = Boolean(passport?.approvedVersionId);
  const credentialSubmitted = credRows.some(
    (c) => c.lifecycleStatus !== "draft" && c.lifecycleStatus !== "archived"
  );
  const credentialPendingReview = credRows.some(
    (c) => c.lifecycleStatus === "submitted" || c.lifecycleStatus === "under_review"
  );
  const eligibleCredentialsAvailable = credRows.some(
    (c) => c.lifecycleStatus === "active"
  );
  const requiredDisclosuresAvailable = discRes.ready;
  const approvedFactsAvailable = factRows.length > 0;
  const logoAvailable = assetRows.some((a) => a.assetType === "business_logo");
  const profilePhotoAvailable = assetRows.some(
    (a) => a.assetType === "profile_photo"
  );

  return {
    brandPassportApproved,
    credentialSubmitted,
    credentialPendingReview,
    eligibleCredentialsAvailable,
    requiredDisclosuresAvailable,
    approvedFactsAvailable,
    logoAvailable,
    profilePhotoAvailable,
    publicIdentityReady:
      brandPassportApproved && requiredDisclosuresAvailable,
    contentGenerationReady:
      brandPassportApproved && requiredDisclosuresAvailable,
    complianceCertified: false,
    independentlyVerified: credRows.some(
      (c) => c.verificationStatus === "independently_verified"
    ),
  };
}

