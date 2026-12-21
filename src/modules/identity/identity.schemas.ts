import { z } from "zod";

export const verifiedIdentitySchema = z.object({
  providerUserId: z.string().trim().min(1, "Provider user ID is required"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("A valid email address is required"),
  emailVerified: z.literal(true, {
    error: "A verified primary email address is required",
  }),
  fullName: z.string().trim().min(1, "Display name is required").max(200),
});

export type VerifiedIdentityInput = z.infer<typeof verifiedIdentitySchema>;

export interface SafeUser {
  id: string;
  email: string;
  fullName: string;
  status: "active" | "invited" | "disabled";
  createdAt: Date;
  updatedAt: Date;
}

