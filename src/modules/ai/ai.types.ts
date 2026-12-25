import type { ChannelType } from "@/modules/channels/channel.types";
import type { ConversationStatus } from "@/modules/conversations/conversation.transitions";
import type { LeadStatus } from "@/modules/leads/lead.transitions";
import type { MessageSenderType } from "@/modules/messages/message.schemas";

export interface SafeAiAgent {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  status: "draft" | "active" | "paused" | "archived";
  modelProvider: string;
  modelName: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface InternalAiAgentConfig extends SafeAiAgent {
  systemPrompt: string;
  configuration: Record<string, unknown>;
}

export interface AiContextMessage {
  id: string;
  senderType: MessageSenderType;
  content: string;
  createdAt: Date;
}

export interface AiConversationContext {
  organization: {
    id: string;
    name: string;
  };
  conversation: {
    id: string;
    channel: ChannelType;
    status: ConversationStatus;
    aiEnabled: boolean;
    assignedUserId: string | null;
  };
  contact: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    lifecycleStatus: string;
  } | null;
  lead: {
    id: string;
    title: string;
    status: LeadStatus;
    priority: string;
    productInterest: string | null;
    investmentHorizon: string | null;
    budgetCurrency: string;
    budgetProvenance: string;
  } | null;
  recentMessages: AiContextMessage[];
  knowledgeContext?: {
    chunks: Array<{
      sourceId: string;
      documentTitle: string;
      documentVersion: number;
      pageNumber: number | null;
      sectionHeading: string | null;
      content: string;
    }>;
    mode: "hybrid" | "lexical_only";
    sufficientKnowledge: boolean;
  };
}

export interface AiProviderRequest {
  model: string;
  systemPrompt: string;
  messages: Array<{
    role: "user" | "assistant";
    content: string;
  }>;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
}

export interface AiProviderResponse {
  rawText: string;
  model: string;
  stopReason: string | null;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
}

