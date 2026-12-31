import { and, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "@/modules/audit/audit.service";
import { contacts } from "@/db/schema/contacts";

export type ContactRecord = typeof contacts.$inferSelect;

export function normalizeEmail(email?: string | null): string | null {
  if (!email) return null;
  const cleaned = email.trim().toLowerCase();
  return cleaned.length > 0 ? cleaned : null;
}

export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 ? digits : null;
}

export interface ContactDedupResult {
  outcome: "created" | "matched" | "ambiguous_conflict";
  contact: ContactRecord | null;
}

/**
 * Safe tenant-scoped contact matching. Never merges conflicting records or
 * overwrites verified details; flags conflicting email/phone matches for review.
 */
export async function resolveOrCreateEnquiryContact(
  tx: DbExecutor,
  input: {
    organizationId: string;
    assignedUserId: string | null;
    name: string;
    email: string | null;
    phone: string | null;
    source: string;
  }
): Promise<ContactDedupResult> {
  const emailNorm = normalizeEmail(input.email);
  const phoneNorm = normalizePhone(input.phone);

  let emailMatch: ContactRecord | null = null;
  let phoneMatch: ContactRecord | null = null;

  if (emailNorm) {
    const rows = await tx
      .select()
      .from(contacts)
      .where(
        and(
          eq(contacts.organizationId, input.organizationId),
          sql`lower(${contacts.email}) = ${emailNorm}`
        )
      )
      .limit(2);
    if (rows.length > 1) {
      return { outcome: "ambiguous_conflict", contact: null };
    }
    emailMatch = rows[0] ?? null;
  }

  if (phoneNorm) {
    const rows = await tx
      .select()
      .from(contacts)
      .where(
        and(
          eq(contacts.organizationId, input.organizationId),
          eq(contacts.phone, phoneNorm)
        )
      )
      .limit(2);
    if (rows.length > 1) {
      return { outcome: "ambiguous_conflict", contact: null };
    }
    phoneMatch = rows[0] ?? null;
  }

  if (emailMatch && phoneMatch) {
    if (emailMatch.id !== phoneMatch.id) {
      return { outcome: "ambiguous_conflict", contact: null };
    }
    return { outcome: "matched", contact: emailMatch };
  }

  if (emailMatch) {
    return { outcome: "matched", contact: emailMatch };
  }
  if (phoneMatch) {
    return { outcome: "matched", contact: phoneMatch };
  }

  const parts = input.name.trim().split(/\s+/);
  const firstName = parts[0] ?? input.name.trim();
  const lastName = parts.length > 1 ? parts.slice(1).join(" ") : null;

  const [created] = await tx
    .insert(contacts)
    .values({
      organizationId: input.organizationId,
      firstName,
      lastName,
      email: emailNorm,
      phone: phoneNorm,
      source: input.source,
      lifecycleStatus: "lead",
      assignedUserId: input.assignedUserId,
    })
    .returning();

  return { outcome: "created", contact: created! };
}

