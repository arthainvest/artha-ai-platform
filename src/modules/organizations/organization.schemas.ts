import { z } from "zod";
import type { Role } from "@/modules/authorization/roles";

export const createOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Organization name must be at least 2 characters")
    .max(120, "Organization name must be at most 120 characters"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Organization slug must be at least 2 characters")
    .max(64, "Organization slug must be at most 64 characters")
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Slug may only contain lowercase letters, numbers, and single hyphens"
    ),
});

export const organizationIdSchema = z
  .string()
  .uuid("Invalid organization ID format");

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export interface SafeOrganization {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

export interface OrganizationWithRole extends SafeOrganization {
  role: Role;
}

