import { z } from "zod";
import { credentialTypeEnum } from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export const createCredentialSchema = z
  .object({
    credentialType: z.enum(credentialTypeEnum.enumValues),
    credentialIdentifier: z.string().trim().min(2).max(120),
    issuingAuthority: z.string().trim().min(2).max(160),
    title: z.string().trim().min(2).max(160),
    holderName: z.string().trim().min(2).max(160),
    issuedAt: z.coerce.date().nullish(),
    expiresAt: z.coerce.date().nullish(),
    publicVisibility: z.boolean().default(false),
  })
  .strict()
  .refine(
    (d) =>
      !d.issuedAt ||
      !d.expiresAt ||
      d.expiresAt.getTime() > d.issuedAt.getTime(),
    "expiresAt must be after issuedAt"
  );

export const updateCredentialDraftSchema = z
  .object({
    expectedRevision: z.number().int().min(1).optional(),
    credentialIdentifier: z.string().trim().min(2).max(120).optional(),
    issuingAuthority: z.string().trim().min(2).max(160).optional(),
    title: z.string().trim().min(2).max(160).optional(),
    holderName: z.string().trim().min(2).max(160).optional(),
    issuedAt: z.coerce.date().nullable().optional(),
    expiresAt: z.coerce.date().nullable().optional(),
    publicVisibility: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) => Object.keys(d).some((k) => k !== "expectedRevision"),
    "At least one updatable field must be provided"
  );

export const credentialReviewActionSchema = z
  .object({
    versionId: z.string().uuid("Invalid versionId"),
    reason: z.string().trim().min(2).max(500).optional(),
  })
  .strict();

export const credentialRejectSchema = z
  .object({
    versionId: z.string().uuid("Invalid versionId"),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const credentialRevokeSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const listCredentialsQuerySchema = paginationQuerySchema;

