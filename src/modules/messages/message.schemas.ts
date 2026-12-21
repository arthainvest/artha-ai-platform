import { z } from "zod";
import type {
  messageContentTypeEnum,
  messageSenderTypeEnum,
} from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";

export type MessageSenderType =
  (typeof messageSenderTypeEnum.enumValues)[number];
export type MessageContentType =
  (typeof messageContentTypeEnum.enumValues)[number];

/**
 * Schema for advisor-initiated messages via HTTP API.
 * Strictly forbids senderType, senderId, organizationId, or conversationId.
 */
export const sendAdvisorMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, "Message content is required")
      .max(10000, "Message content must be at most 10000 characters"),
    contentType: z
      .enum(["text", "markdown", "structured", "attachment"])
      .default("text"),
    externalMessageId: z.string().trim().min(1).max(200).nullish(),
    metadata: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export const listMessagesQuerySchema = paginationQuerySchema;

export type SendAdvisorMessageInput = z.infer<typeof sendAdvisorMessageSchema>;
export type ListMessagesQuery = z.infer<typeof listMessagesQuerySchema>;

export interface SafeMessage {
  id: string;
  organizationId: string;
  conversationId: string;
  senderType: MessageSenderType;
  senderId: string | null;
  content: string;
  contentType: MessageContentType;
  metadata: Record<string, unknown>;
  externalMessageId: string | null;
  createdAt: Date;
}

