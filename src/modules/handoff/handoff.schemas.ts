import { z } from "zod";

export const handoffConversationSchema = z
  .object({
    assignedUserId: z.string().uuid("Invalid assignedUserId").nullish(),
    reason: z
      .string()
      .trim()
      .min(3, "Handoff reason must be at least 3 characters")
      .max(500, "Handoff reason must be at most 500 characters"),
  })
  .strict();

export const aiControlSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "Reason must be at least 3 characters")
      .max(500, "Reason must be at most 500 characters")
      .optional(),
  })
  .strict()
  .default({});

export type HandoffConversationInput = z.infer<
  typeof handoffConversationSchema
>;
export type AiControlInput = z.infer<typeof aiControlSchema>;

