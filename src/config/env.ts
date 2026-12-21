import { z } from "zod";

const postgresUrlSchema = z
  .string()
  .url("Database URL must be a valid PostgreSQL connection URL")
  .refine(
    (url) => url.startsWith("postgres://") || url.startsWith("postgresql://"),
    "Database URL must use postgres:// or postgresql:// scheme"
  );

const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  APP_NAME: z.string().min(1).default("Artha AI"),
  APP_VERSION: z.string().min(1).default("0.1.0"),
  DATABASE_URL: postgresUrlSchema.optional(),
  TEST_DATABASE_URL: postgresUrlSchema.optional(),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1).optional(),
  CLERK_SECRET_KEY: z.string().min(1).optional(),
  CLERK_WEBHOOK_SECRET: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_DEFAULT_MODEL: z
    .string()
    .min(1)
    .default("claude-sonnet-4-20250514"),
  ANTHROPIC_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(120000)
    .default(25000),
  AI_CONTEXT_MESSAGE_LIMIT: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20),
  AI_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.65),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Parses and validates process.env without requiring live database, Clerk,
 * or Anthropic credentials at build or unit-test time.
 */
export function getEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    APP_NAME: process.env.APP_NAME,
    APP_VERSION: process.env.APP_VERSION,
    DATABASE_URL: process.env.DATABASE_URL || undefined,
    TEST_DATABASE_URL: process.env.TEST_DATABASE_URL || undefined,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || undefined,
    CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY || undefined,
    CLERK_WEBHOOK_SECRET: process.env.CLERK_WEBHOOK_SECRET || undefined,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || undefined,
    ANTHROPIC_DEFAULT_MODEL: process.env.ANTHROPIC_DEFAULT_MODEL || undefined,
    ANTHROPIC_TIMEOUT_MS: process.env.ANTHROPIC_TIMEOUT_MS || undefined,
    AI_CONTEXT_MESSAGE_LIMIT: process.env.AI_CONTEXT_MESSAGE_LIMIT || undefined,
    AI_CONFIDENCE_THRESHOLD: process.env.AI_CONFIDENCE_THRESHOLD || undefined,
  });

  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  return parsed.data;
}

export function getDatabaseUrl(): string {
  const env = getEnv();
  if (!env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not configured. Set it in .env.local before connecting to PostgreSQL."
    );
  }
  return env.DATABASE_URL;
}

export function getTestDatabaseUrl(): string {
  const env = getEnv();
  if (!env.TEST_DATABASE_URL) {
    throw new Error(
      "TEST_DATABASE_URL is not configured. Set a non-production test database URL before running DB integration tests."
    );
  }
  return env.TEST_DATABASE_URL;
}

export function getClerkWebhookSecret(): string {
  const env = getEnv();
  if (!env.CLERK_WEBHOOK_SECRET) {
    throw new Error(
      "CLERK_WEBHOOK_SECRET is not configured. Set it in .env.local before verifying Clerk webhooks."
    );
  }
  return env.CLERK_WEBHOOK_SECRET;
}

export function getAnthropicApiKey(): string {
  const env = getEnv();
  if (!env.ANTHROPIC_API_KEY) {
    throw new Error(
      "ANTHROPIC_API_KEY is not configured. Set it in .env.local before invoking Anthropic Claude."
    );
  }
  return env.ANTHROPIC_API_KEY;
}
