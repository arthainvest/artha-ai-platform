import { z } from "zod";
import { contactLifecycleStatusEnum } from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export type ContactLifecycleStatus =
  (typeof contactLifecycleStatusEnum.enumValues)[number];

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Conservatively normalizes phone numbers without assuming a country code:
 * strips spaces, dashes, dots, and parentheses while keeping leading '+'.
 */
export function normalizePhone(phone: string): string {
  const trimmed = phone.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/[^\d]/g, "");
  return hasPlus ? `+${digits}` : digits;
}

const optionalEmailSchema = z
  .string()
  .trim()
  .email("Invalid email address")
  .transform(normalizeEmail)
  .nullish();

const optionalPhoneSchema = z
  .string()
  .trim()
  .transform(normalizePhone)
  .refine(
    (val) => val === "" || /^\+?\d{7,20}$/.test(val),
    "Phone must contain 7 to 20 digits with an optional leading +"
  )
  .transform((val) => (val === "" ? null : val))
  .nullish();

const creatableLifecycleSchema = z.enum([
  "prospect",
  "lead",
  "customer",
  "inactive",
]);

export const createContactSchema = z
  .object({
    firstName: z
      .string()
      .trim()
      .min(1, "First name is required")
      .max(100, "First name must be at most 100 characters"),
    lastName: z
      .string()
      .trim()
      .max(100, "Last name must be at most 100 characters")
      .nullish(),
    email: optionalEmailSchema,
    phone: optionalPhoneSchema,
    source: z.string().trim().min(1).max(64).default("manual"),
    lifecycleStatus: creatableLifecycleSchema.default("prospect"),
    assignedUserId: z.string().uuid("Invalid assignedUserId").nullish(),
    metadata: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export const updateContactSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().max(100).nullish(),
    email: optionalEmailSchema,
    phone: optionalPhoneSchema,
    source: z.string().trim().min(1).max(64).optional(),
    lifecycleStatus: creatableLifecycleSchema.optional(),
    assignedUserId: z.string().uuid("Invalid assignedUserId").nullish(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one updatable field must be provided",
  });

export const contactIdParamSchema = z.string().uuid("Invalid contact ID format");

export const listContactsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  email: z.string().trim().transform(normalizeEmail).optional(),
  phone: z.string().trim().transform(normalizePhone).optional(),
  lifecycleStatus: z.enum(contactLifecycleStatusEnum.enumValues).optional(),
  source: z.string().trim().max(64).optional(),
  assignedUserId: z.string().uuid("Invalid assignedUserId").optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  createdFrom: z.coerce.date().optional(),
  createdTo: z.coerce.date().optional(),
});

export type CreateContactInput = z.infer<typeof createContactSchema>;
export type UpdateContactInput = z.infer<typeof updateContactSchema>;
export type ListContactsQuery = z.infer<typeof listContactsQuerySchema>;

export interface SafeContact {
  id: string;
  organizationId: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  source: string;
  lifecycleStatus: ContactLifecycleStatus;
  assignedUserId: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface DuplicateContactWarning {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  matchReason: "email" | "phone" | "email_and_phone";
}

