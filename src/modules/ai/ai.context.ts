import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@/db";
import {
  contacts,
  conversations,
  leads,
  messages,
  organizations,
} from "@/db/schema";
import { NotFoundError } from "@/modules/authorization/authorization.errors";
import { redactSensitiveText } from "./ai.safety";
import type { AiConversationContext } from "./ai.types";

export interface BuiltAiContextResult {
  context: AiConversationContext;
  sensitiveInputDetected: boolean;
  redactedCategories: string[];
}

/**
 * Builds a bounded, organization-scoped conversation context for the AI engine.
 * Excludes audit logs, unrelated contacts, secrets, and raw sensitive values.
 */
export async function buildAiConversationContext(
  db: Database,
  organizationId: string,
  conversationId: string,
  messageLimit: number
): Promise<BuiltAiContextResult> {
  const convRows = await db
    .select({
      conversation: conversations,
      orgName: organizations.name,
      contactId: contacts.id,
      contactFirstName: contacts.firstName,
      contactLastName: contacts.lastName,
      contactLifecycleStatus: contacts.lifecycleStatus,
      leadId: leads.id,
      leadTitle: leads.title,
      leadStatus: leads.status,
      leadPriority: leads.priority,
      leadProductInterest: leads.productInterest,
      leadInvestmentHorizon: leads.investmentHorizon,
      leadBudgetCurrency: leads.budgetCurrency,
      leadBudgetProvenance: leads.budgetProvenance,
    })
    .from(conversations)
    .innerJoin(
      organizations,
      eq(conversations.organizationId, organizations.id)
    )
    .leftJoin(
      contacts,
      and(
        eq(conversations.organizationId, contacts.organizationId),
        eq(conversations.contactId, contacts.id)
      )
    )
    .leftJoin(
      leads,
      and(
        eq(conversations.organizationId, leads.organizationId),
        eq(conversations.leadId, leads.id)
      )
    )
    .where(
      and(
        eq(conversations.organizationId, organizationId),
        eq(conversations.id, conversationId)
      )
    )
    .limit(1);

  const row = convRows[0];
  if (!row) {
    throw new NotFoundError("Conversation not found");
  }

  const boundedLimit = Math.max(1, Math.min(messageLimit, 50));
  const recentRows = await db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.organizationId, organizationId),
        eq(messages.conversationId, conversationId)
      )
    )
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(boundedLimit);

  const chronological = recentRows.reverse();
  let sensitiveInputDetected = false;
  const redactedCategories = new Set<string>();

  const sanitizedMessages = chronological.map((msg) => {
    const redaction = redactSensitiveText(msg.content);
    if (redaction.detectedSensitiveData) {
      sensitiveInputDetected = true;
      for (const cat of redaction.categories) {
        redactedCategories.add(cat);
      }
    }
    return {
      id: msg.id,
      senderType: msg.senderType,
      content: redaction.sanitizedText,
      createdAt: msg.createdAt,
    };
  });

  const context: AiConversationContext = {
    organization: {
      id: row.conversation.organizationId,
      name: row.orgName,
    },
    conversation: {
      id: row.conversation.id,
      channel: row.conversation.channel,
      status: row.conversation.status,
      aiEnabled: row.conversation.aiEnabled,
      assignedUserId: row.conversation.assignedUserId,
    },
    contact: row.contactId
      ? {
          id: row.contactId,
          firstName: row.contactFirstName,
          lastName: row.contactLastName,
          lifecycleStatus: row.contactLifecycleStatus ?? "prospect",
        }
      : null,
    lead:
      row.leadId && row.leadTitle && row.leadStatus
        ? {
            id: row.leadId,
            title: row.leadTitle,
            status: row.leadStatus,
            priority: row.leadPriority ?? "medium",
            productInterest: row.leadProductInterest,
            investmentHorizon: row.leadInvestmentHorizon,
            budgetCurrency: row.leadBudgetCurrency ?? "INR",
            budgetProvenance: row.leadBudgetProvenance ?? "unverified",
          }
        : null,
    recentMessages: sanitizedMessages,
  };

  return {
    context,
    sensitiveInputDetected,
    redactedCategories: Array.from(redactedCategories),
  };
}

