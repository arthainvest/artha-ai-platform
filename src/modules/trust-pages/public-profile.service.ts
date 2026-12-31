import { and, eq } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { brandAssets } from "@/db/schema/trust";
import { trustPages, trustPageVersions } from "@/db/schema/trust-pages";
import { NotFoundError } from "@/modules/authorization/authorization.errors";
import { assertContentPublicationEligible } from "@/modules/compliance/publication.service";
import { getDocumentStorage } from "@/modules/knowledge/storage/storage.registry";
import { getTrustedProfessionalContext } from "@/modules/trust/trusted-context.service";
import {
  validatePublishedTrustDependencies,
  type TrustPageSnapshot,
} from "./trust-page.service";

/**
 * Escapes RFC 6350 vCard property values to prevent line-break / property injection.
 */
export function escapeVCardValue(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export async function getPublicTrustPageBySlug(
  rawSlug: string,
  db: Database = getDb()
): Promise<TrustPageSnapshot> {
  const slug = rawSlug.trim().toLowerCase();
  const [page] = await db
    .select()
    .from(trustPages)
    .where(and(eq(trustPages.slug, slug), eq(trustPages.status, "published")))
    .limit(1);

  if (!page || !page.publishedVersionId) {
    throw new NotFoundError("Public profile not found");
  }

  const depCheck = await validatePublishedTrustDependencies(page, db);
  if (!depCheck.valid) {
    throw new NotFoundError("Public profile not available");
  }

  const [ver] = await db
    .select()
    .from(trustPageVersions)
    .where(eq(trustPageVersions.id, page.publishedVersionId))
    .limit(1);
  if (!ver) {
    throw new NotFoundError("Public profile not found");
  }

  // Immediate live safety revalidation of critical disclosures & credentials
  const liveCtx = await getTrustedProfessionalContext(
    page.organizationId,
    page.professionalId,
    { db }
  );
  if (liveCtx.disclosures.length === 0) {
    throw new NotFoundError("Public profile disclosures unavailable");
  }

  const snapshot = ver.snapshotData as unknown as TrustPageSnapshot;
  const liveCredIds = new Set(
    liveCtx.credentials.filter((c) => c.publicVisibility).map((c) => c.credentialId)
  );
  const liveAssetIds = new Set(liveCtx.assets.map((a) => a.assetId));

  const rawContentIds = Array.isArray(
    (snapshot as unknown as Record<string, unknown>).approvedContentVersionIds
  )
    ? ((snapshot as unknown as Record<string, unknown>)
        .approvedContentVersionIds as string[])
    : [];

  const eligibleContentVersionIds: string[] = [];
  for (const contentVerId of rawContentIds) {
    const check = await assertContentPublicationEligible(
      page.organizationId,
      page.professionalId,
      contentVerId,
      "website",
      db
    );
    if (check.eligible) {
      eligibleContentVersionIds.push(contentVerId);
    }
  }

  return {
    ...snapshot,
    slug: page.slug,
    credentials: snapshot.credentials.filter((c) =>
      liveCredIds.has(c.credentialId)
    ),
    assets: snapshot.assets.filter((a) => liveAssetIds.has(a.assetId)),
    ...(rawContentIds.length > 0
      ? { approvedContentVersionIds: eligibleContentVersionIds }
      : {}),
  };
}

export async function resolvePublicIdentity(
  publicId: string,
  db: Database = getDb()
): Promise<{
  publicId: string;
  slug: string;
  profileUrl: string;
  snapshot: TrustPageSnapshot;
}> {
  const [page] = await db
    .select()
    .from(trustPages)
    .where(
      and(eq(trustPages.publicId, publicId), eq(trustPages.status, "published"))
    )
    .limit(1);

  if (!page) {
    throw new NotFoundError("Public identity not found");
  }

  const snapshot = await getPublicTrustPageBySlug(page.slug, db);
  const baseUrl = getEnv().PUBLIC_APP_BASE_URL.replace(/\/+$/, "");
  return {
    publicId: page.publicId,
    slug: page.slug,
    profileUrl: `${baseUrl}/api/public/trust-pages/${page.slug}`,
    snapshot,
  };
}

export function buildDigitalBusinessCard(
  publicId: string,
  snapshot: TrustPageSnapshot
) {
  const baseUrl = getEnv().PUBLIC_APP_BASE_URL.replace(/\/+$/, "");
  const identityUrl = `${baseUrl}/api/public/identity/${publicId}`;

  return {
    publicId,
    identityUrl,
    qrPayloadUrl: identityUrl,
    displayName: snapshot.brand.displayName,
    businessName: snapshot.brand.businessName,
    professionalTitle: snapshot.brand.professionalTitle,
    phone: snapshot.ctas.phone,
    email: snapshot.ctas.email,
    websiteUrl: snapshot.ctas.websiteUrl,
    whatsappUrl: snapshot.ctas.whatsappUrl,
    socialLinks: snapshot.brand.publicContact.socialLinks,
    credentials: snapshot.credentials.map((c) => ({
      title: c.title,
      identifier: c.credentialIdentifier,
      verificationLabel: c.verificationLabel,
    })),
    assets: snapshot.assets.map((a) => ({
      assetId: a.assetId,
      assetType: a.assetType,
      url: `${baseUrl}/api/public/trust-pages/${snapshot.slug}/assets/${a.assetId}`,
    })),
  };
}

export function buildVCardDocument(
  publicId: string,
  snapshot: TrustPageSnapshot
): string {
  const baseUrl = getEnv().PUBLIC_APP_BASE_URL.replace(/\/+$/, "");
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${escapeVCardValue(snapshot.brand.displayName)}`,
    ...(snapshot.brand.businessName
      ? [`ORG:${escapeVCardValue(snapshot.brand.businessName)}`]
      : []),
    ...(snapshot.brand.professionalTitle
      ? [`TITLE:${escapeVCardValue(snapshot.brand.professionalTitle)}`]
      : []),
    ...(snapshot.ctas.phone
      ? [`TEL;TYPE=WORK,VOICE:${escapeVCardValue(snapshot.ctas.phone)}`]
      : []),
    ...(snapshot.ctas.email
      ? [`EMAIL;TYPE=WORK:${escapeVCardValue(snapshot.ctas.email)}`]
      : []),
    `URL:${escapeVCardValue(`${baseUrl}/api/public/identity/${publicId}`)}`,
    "END:VCARD",
  ];
  return `${lines.join("\r\n")}\r\n`;
}

export async function getPublicBrandAssetBytes(
  rawSlug: string,
  assetId: string,
  db: Database = getDb()
): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
  const snapshot = await getPublicTrustPageBySlug(rawSlug, db);
  const allowed = snapshot.assets.find((a) => a.assetId === assetId);
  if (!allowed) {
    throw new NotFoundError("Public asset not found");
  }

  const [asset] = await db
    .select()
    .from(brandAssets)
    .where(
      and(
        eq(brandAssets.id, assetId),
        eq(brandAssets.status, "approved"),
        eq(brandAssets.publicEligible, true)
      )
    )
    .limit(1);
  if (!asset) {
    throw new NotFoundError("Public asset not found");
  }

  const storage = getDocumentStorage();
  const buffer = await storage.read(asset.storageKey);
  return {
    buffer,
    mimeType: asset.mimeType,
    filename: asset.originalFilename,
  };
}

