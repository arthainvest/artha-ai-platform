import { z } from "zod";

export const updateWidgetConfigSchema = z
  .object({
    enabled: z.boolean().optional(),
    allowedOrigins: z
      .array(
        z
          .string()
          .trim()
          .url("Each allowed origin must be a valid URL")
          .refine(
            (u) => u.startsWith("https://") || u.startsWith("http://localhost"),
            "Allowed origins must use https:// (or http://localhost for local dev)"
          )
      )
      .max(20)
      .optional(),
    welcomeMessage: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.enabled !== undefined ||
      d.allowedOrigins !== undefined ||
      d.welcomeMessage !== undefined,
    "At least one field must be provided"
  );

export const createWidgetSessionSchema = z
  .object({
    firstName: z.string().trim().min(1).max(80).default("Website Visitor"),
    email: z.string().trim().email().max(160).optional(),
    phone: z.string().trim().min(7).max(20).optional(),
  })
  .strict()
  .default({ firstName: "Website Visitor" });

export const sendWidgetMessageSchema = z
  .object({
    content: z.string().trim().min(1).max(2000),
    externalMessageId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

