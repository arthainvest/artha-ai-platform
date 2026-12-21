import { z } from "zod";
import { channelTypeEnum, conversationStatusEnum } from "@/db/schema/enums";
import { paginationQuerySchema } from "@/lib/pagination";
import type { ChannelType } from "@/modules/channels/channel.types";
import type { LeadStatus } from "@/modules/leads/lead.transitions";
import type { ConversationStatus } from "./conversation.transitions";

export const conversationIdParamSchema = z
  .string()
  .uuid("Invalid conversation ID format");

export const createConversationSchema = z
  .object({
    contactId: z.string().uuid("Invalid contactId format"),
    leadId: z.string().uuid("Invalid leadId format").nullish(),
    channel: z.enum(channelTypeEnum.enumValues).default("website"),
    status: z
      .enum(["open", "waiting_customer", "waiting_advisor"])
      .default("open"),
    assignedUserId: z.string().uuid("Invalid assignedUserId").nullish(),
    aiEnabled: z.boolean().default(true),
  })
  .strict();

export const updateConversationSchema = z
  .object({
    leadId: z.string().uuid("Invalid leadId format").nullish(),
    status: z.enum(conversationStatusEnum.enumValues).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one updatable field must be provided",
  });

export const assignConversationSchema = z
  .object({
    assignedUserId: z.string().uuid("Invalid assignedUserId").nullable(),
  })
  .strict();

export const listConversationsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  contactId: z.string().uuid("Invalid contactId").optional(),
  leadId: z.string().uuid("Invalid leadId").optional(),
  status: z.enum(conversationStatusEnum.enumValues).optional(),
  channel: z.enum(channelTypeEnum.enumValues).optional(),
  assignedUserId: z.string().uuid("Invalid assignedUserId").optional(),
  createdFrom: z.coerce.date().optional(),
  createdTo: z.coerce.date().optional(),
});

export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export type UpdateConversationInput = z.infer<typeof updateConversationSchema>;
export type AssignConversationInput = z.infer<typeof assignConversationSchema>;
export type ListConversationsQuery = z.infer<
  typeof listConversationsQuerySchema
>;

export interface SafeConversation {
  id: string;
  organizationId: string;
  contactId: string;
  leadId: string | null;
  channel: ChannelType;
  status: ConversationStatus;
  assignedUserId: string | null;
  aiEnabled: boolean;
  startedAt: Date;
  lastMessageAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SafeConversationDetail extends SafeConversation {
  contact: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    phone: string | null;
  };
  lead: {
    id: string;
    title: string;
    status: LeadStatus;
  } | null;
}

