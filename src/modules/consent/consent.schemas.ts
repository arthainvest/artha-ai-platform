import { z } from "zod";
import {
  channelTypeEnum,
  consentStatusEnum,
  consentTypeEnum,
} from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export type ConsentType = (typeof consentTypeEnum.enumValues)[number];
export type ConsentChannel = (typeof channelTypeEnum.enumValues)[number];
export type ConsentStatus = (typeof consentStatusEnum.enumValues)[number];

export const CONSENT_SOURCES = [
  "web_form",
  "signed_document",
  "recorded_call",
  "whatsapp_opt_in",
  "email_confirmation",
  "in_person_advisor",
] as const;

export const recordConsentSchema = z
  .object({
    consentType: z.enum(consentTypeEnum.enumValues),
    channel: z.enum(channelTypeEnum.enumValues),
    purpose: z.string().trim().min(3).max(200),
    consentSource: z.enum(CONSENT_SOURCES),
    consentTextVersion: z.string().trim().min(1).max(64),
    grantedAt: z.coerce.date().optional(),
  })
  .strict();

export type RecordConsentInput = z.infer<typeof recordConsentSchema>;

export const withdrawConsentSchema = z
  .object({
    consentType: z.enum(consentTypeEnum.enumValues),
    channel: z.enum(channelTypeEnum.enumValues),
    purpose: z.string().trim().min(3).max(200),
    consentSource: z.enum(CONSENT_SOURCES).default("in_person_advisor"),
    consentTextVersion: z.string().trim().min(1).max(64).default("withdrawal-v1"),
    withdrawnAt: z.coerce.date().optional(),
  })
  .strict();

export type WithdrawConsentInput = z.infer<typeof withdrawConsentSchema>;

export const listConsentsQuerySchema = paginationQuerySchema.extend({
  consentType: z.enum(consentTypeEnum.enumValues).optional(),
  channel: z.enum(channelTypeEnum.enumValues).optional(),
  status: z.enum(consentStatusEnum.enumValues).optional(),
});

export type ListConsentsQuery = z.infer<typeof listConsentsQuerySchema>;

