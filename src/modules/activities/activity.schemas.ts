import { z } from "zod";
import { paginationQuerySchema } from "@/lib/pagination";

export const LEAD_ACTIVITY_TYPES = [
  "lead_created",
  "lead_updated",
  "status_changed",
  "assigned",
  "reassigned",
  "note_added",
  "follow_up_scheduled",
  "lead_converted",
  "lead_lost",
  "lead_reopened",
] as const;

export type LeadActivityType = (typeof LEAD_ACTIVITY_TYPES)[number];

export const addActivityNoteSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(1, "Note description is required")
      .max(2000, "Note description must be at most 2000 characters"),
    metadata: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

export const listActivitiesQuerySchema = paginationQuerySchema;

export type AddActivityNoteInput = z.infer<typeof addActivityNoteSchema>;
export type ListActivitiesQuery = z.infer<typeof listActivitiesQuerySchema>;

export interface SafeLeadActivity {
  id: string;
  organizationId: string;
  leadId: string;
  actorUserId: string | null;
  activityType: string;
  description: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

