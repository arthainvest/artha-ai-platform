import { z } from "zod";
import { getEnv } from "@/config/env";
import type { Database } from "@/db";
import { getEffectiveContactConsent } from "@/modules/consent/consent.service";
import type { ConsentChannel, ConsentType } from "@/modules/consent/consent.schemas";
import { findContactById } from "@/modules/contacts/contact.repository";
import {
  findOrganizationById,
  findOrganizationMembership,
} from "@/modules/organizations/organization.repository";
import { findUserById } from "@/modules/identity/identity.repository";

export type SuppressionReason =
  | "consent_withdrawn"
  | "contact_archived"
  | "invalid_destination"
  | "provider_disabled"
  | "recipient_inactive"
  | "organization_inactive"
  | "unsupported_channel"
  | "policy_denied";

export interface CommunicationPolicyDecision {
  allowed: boolean;
  suppressionReason?: SuppressionReason;
  destination?: string;
}

const emailSchema = z.string().trim().email();

/**
 * Centralized communication authorization policy.
 * Distinguishes internal advisor notifications from customer-facing
 * communications and enforces consent, destination, org, and provider checks.
 */
export async function evaluateCommunicationPolicy(
  db: Database,
  input: {
    organizationId: string;
    channel: "in_app" | "email" | "whatsapp" | "sms";
    purpose: "service" | "marketing" | "internal";
    recipientUserId?: string | null;
    contactId?: string | null;
    consentType?: ConsentType;
    consentPurpose?: string;
    templateEligible?: boolean;
  }
): Promise<CommunicationPolicyDecision> {
  if (input.templateEligible === false) {
    return { allowed: false, suppressionReason: "policy_denied" };
  }

  const org = await findOrganizationById(db, input.organizationId);
  if (!org || org.status !== "active") {
    return { allowed: false, suppressionReason: "organization_inactive" };
  }

  if (input.channel === "whatsapp" || input.channel === "sms") {
    return { allowed: false, suppressionReason: "unsupported_channel" };
  }

  const env = getEnv();
  if (input.channel === "email") {
    if (!env.EMAIL_DELIVERY_ENABLED || env.EMAIL_PROVIDER === "disabled") {
      return { allowed: false, suppressionReason: "provider_disabled" };
    }
  }

  if (input.recipientUserId && !input.contactId) {
    if (input.purpose !== "internal") {
      return { allowed: false, suppressionReason: "policy_denied" };
    }
    const membership = await findOrganizationMembership(
      db,
      input.organizationId,
      input.recipientUserId
    );
    if (!membership || membership.status !== "active") {
      return { allowed: false, suppressionReason: "recipient_inactive" };
    }
    const user = await findUserById(db, input.recipientUserId);
    if (!user || user.status !== "active") {
      return { allowed: false, suppressionReason: "recipient_inactive" };
    }
    if (input.channel === "email") {
      const validEmail = emailSchema.safeParse(user.email);
      if (!validEmail.success) {
        return { allowed: false, suppressionReason: "invalid_destination" };
      }
      return { allowed: true, destination: validEmail.data };
    }
    return { allowed: true };
  }

  if (input.contactId && !input.recipientUserId) {
    if (input.purpose === "internal") {
      return { allowed: false, suppressionReason: "policy_denied" };
    }
    if (input.channel === "in_app") {
      return { allowed: false, suppressionReason: "unsupported_channel" };
    }
    const contact = await findContactById(
      db,
      input.organizationId,
      input.contactId
    );
    if (!contact || contact.lifecycleStatus === "archived") {
      return { allowed: false, suppressionReason: "contact_archived" };
    }

    const consentType: ConsentType =
      input.consentType ??
      (input.purpose === "marketing"
        ? "marketing_communication"
        : "service_communication");

    const consentChannel: ConsentChannel = input.channel;
    const consent = await getEffectiveContactConsent(
      db,
      input.organizationId,
      contact.id,
      consentType,
      consentChannel,
      input.consentPurpose
    );
    if (!consent.permitted) {
      return { allowed: false, suppressionReason: "consent_withdrawn" };
    }

    if (input.channel === "email") {
      const validEmail = emailSchema.safeParse(contact.email);
      if (!validEmail.success) {
        return { allowed: false, suppressionReason: "invalid_destination" };
      }
      return { allowed: true, destination: validEmail.data };
    }
    return { allowed: true };
  }

  return { allowed: false, suppressionReason: "policy_denied" };
}

