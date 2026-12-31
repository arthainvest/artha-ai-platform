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
  OPENAI_API_KEY: z.string().min(1).optional(),
  EMBEDDING_PROVIDER: z.enum(["openai"]).default("openai"),
  EMBEDDING_MODEL: z.string().min(1).default("text-embedding-3-small"),
  EMBEDDING_DIMENSIONS: z.coerce
    .number()
    .int()
    .refine((v) => v === 1536, "EMBEDDING_DIMENSIONS must match schema (1536)")
    .default(1536),
  EMBEDDING_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(120000)
    .default(20000),
  EMBEDDING_BATCH_SIZE: z.coerce.number().int().min(1).max(128).default(32),
  KNOWLEDGE_STORAGE_DIR: z.string().min(1).default(".data/knowledge"),
  KNOWLEDGE_MAX_UPLOAD_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(52428800)
    .default(10485760),
  KNOWLEDGE_MAX_PDF_PAGES: z.coerce.number().int().min(1).max(1000).default(200),
  KNOWLEDGE_MAX_EXTRACTED_CHARS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(5000000)
    .default(500000),
  KNOWLEDGE_MAX_CHUNKS: z.coerce.number().int().min(1).max(5000).default(1000),
  KNOWLEDGE_CHUNK_SIZE: z.coerce.number().int().min(200).max(10000).default(2800),
  KNOWLEDGE_CHUNK_OVERLAP: z.coerce
    .number()
    .int()
    .min(0)
    .max(2000)
    .default(400),
  RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(6),
  RAG_MAX_CONTEXT_CHARS: z.coerce
    .number()
    .int()
    .min(500)
    .max(50000)
    .default(12000),
  AUTOMATION_WORKER_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(10),
  AUTOMATION_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(2),
  AUTOMATION_POLL_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(200)
    .max(60000)
    .default(2000),
  AUTOMATION_LEASE_DURATION_MS: z.coerce
    .number()
    .int()
    .min(5000)
    .max(600000)
    .default(60000),
  AUTOMATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  AUTOMATION_RETRY_BASE_MS: z.coerce
    .number()
    .int()
    .min(500)
    .max(60000)
    .default(5000),
  AUTOMATION_RETRY_MAX_MS: z.coerce
    .number()
    .int()
    .min(5000)
    .max(3600000)
    .default(300000),
  AUTOMATION_MAX_CHAIN_DEPTH: z.coerce.number().int().min(1).max(20).default(5),
  AUTOMATION_MAX_ACTIONS: z.coerce.number().int().min(1).max(50).default(10),
  AUTOMATION_MAX_CONDITIONS: z.coerce.number().int().min(1).max(100).default(25),
  EMAIL_PROVIDER: z.enum(["disabled", "resend", "mock"]).default("disabled"),
  EMAIL_DELIVERY_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM_ADDRESS: z.string().email().optional(),
  EMAIL_REPLY_TO_ADDRESS: z.string().email().optional(),
  NOTIFICATION_WORKER_BATCH_SIZE: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(10),
  NOTIFICATION_WORKER_CONCURRENCY: z.coerce
    .number()
    .int()
    .min(1)
    .max(20)
    .default(2),
  NOTIFICATION_POLL_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(200)
    .max(60000)
    .default(2000),
  NOTIFICATION_LEASE_DURATION_MS: z.coerce
    .number()
    .int()
    .min(5000)
    .max(600000)
    .default(60000),
  NOTIFICATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  NOTIFICATION_RETRY_BASE_MS: z.coerce
    .number()
    .int()
    .min(500)
    .max(60000)
    .default(5000),
  NOTIFICATION_RETRY_MAX_MS: z.coerce
    .number()
    .int()
    .min(5000)
    .max(3600000)
    .default(300000),
  WHATSAPP_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().min(1).optional(),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().min(1).optional(),
  WHATSAPP_APP_SECRET: z.string().min(1).optional(),
  RATE_LIMIT_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  TRUST_PROXY_HEADERS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(128).max(8192).default(1024),
  AI_MAX_CONCURRENT_RUNS_PER_ORG: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .default(5),
  WIDGET_SESSION_TTL_MINUTES: z.coerce
    .number()
    .int()
    .min(5)
    .max(1440)
    .default(120),
  DOCUMENT_STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
  OBJECT_STORAGE_ENDPOINT: z.string().url().optional(),
  OBJECT_STORAGE_REGION: z.string().min(1).optional(),
  OBJECT_STORAGE_BUCKET: z.string().min(1).optional(),
  OBJECT_STORAGE_ACCESS_KEY_ID: z.string().min(1).optional(),
  OBJECT_STORAGE_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  PUBLIC_APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  PUBLIC_TRUST_PAGES_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  PUBLIC_WIDGET_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  CONTENT_GENERATION_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  CONTENT_MAX_INPUT_TOKENS: z.coerce
    .number()
    .int()
    .min(500)
    .max(16000)
    .default(4000),
  CONTENT_MAX_OUTPUT_TOKENS: z.coerce
    .number()
    .int()
    .min(128)
    .max(4096)
    .default(1500),
  CONTENT_MAX_CONCURRENT_RUNS_PER_ORG: z.coerce
    .number()
    .int()
    .min(1)
    .max(20)
    .default(3),
  CONTENT_GENERATION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(120000)
    .default(25000),
  COMPLIANCE_PREFLIGHT_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  COMPLIANCE_AI_ADVISORY_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  COMPLIANCE_POLICY_PACK_VERSION: z
    .string()
    .trim()
    .min(1)
    .default("2026.1-conservative-mfd"),
  PUBLIC_ENQUIRIES_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  PUBLIC_BOOKING_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  APPOINTMENT_TOKEN_EXPIRY_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(720)
    .default(168),
  APPOINTMENT_MAX_HORIZON_DAYS: z.coerce
    .number()
    .int()
    .min(1)
    .max(180)
    .default(60),
  ANALYTICS_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  ANALYTICS_ANONYMOUS_SESSIONS_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  ANALYTICS_ATTRIBUTION_WINDOW_DAYS: z.coerce
    .number()
    .int()
    .min(1)
    .max(365)
    .default(30),
  ANALYTICS_RETENTION_DAYS: z.coerce
    .number()
    .int()
    .min(30)
    .max(1825)
    .default(365),
  ANALYTICS_BATCH_SIZE: z.coerce.number().int().min(10).max(1000).default(100),
  PLATFORM_ADMIN_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  AUTOMATION_TEMPLATES_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  OPERATIONAL_MAX_RETRY_COUNT: z.coerce
    .number()
    .int()
    .min(1)
    .max(20)
    .default(5),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Parses and validates process.env without requiring live database, Clerk,
 * Anthropic, or OpenAI credentials at build or unit-test time.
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
    OPENAI_API_KEY: process.env.OPENAI_API_KEY || undefined,
    EMBEDDING_PROVIDER: process.env.EMBEDDING_PROVIDER || undefined,
    EMBEDDING_MODEL: process.env.EMBEDDING_MODEL || undefined,
    EMBEDDING_DIMENSIONS: process.env.EMBEDDING_DIMENSIONS || undefined,
    EMBEDDING_TIMEOUT_MS: process.env.EMBEDDING_TIMEOUT_MS || undefined,
    EMBEDDING_BATCH_SIZE: process.env.EMBEDDING_BATCH_SIZE || undefined,
    KNOWLEDGE_STORAGE_DIR: process.env.KNOWLEDGE_STORAGE_DIR || undefined,
    KNOWLEDGE_MAX_UPLOAD_BYTES:
      process.env.KNOWLEDGE_MAX_UPLOAD_BYTES || undefined,
    KNOWLEDGE_MAX_PDF_PAGES: process.env.KNOWLEDGE_MAX_PDF_PAGES || undefined,
    KNOWLEDGE_MAX_EXTRACTED_CHARS:
      process.env.KNOWLEDGE_MAX_EXTRACTED_CHARS || undefined,
    KNOWLEDGE_MAX_CHUNKS: process.env.KNOWLEDGE_MAX_CHUNKS || undefined,
    KNOWLEDGE_CHUNK_SIZE: process.env.KNOWLEDGE_CHUNK_SIZE || undefined,
    KNOWLEDGE_CHUNK_OVERLAP: process.env.KNOWLEDGE_CHUNK_OVERLAP || undefined,
    RAG_TOP_K: process.env.RAG_TOP_K || undefined,
    RAG_MAX_CONTEXT_CHARS: process.env.RAG_MAX_CONTEXT_CHARS || undefined,
    AUTOMATION_WORKER_BATCH_SIZE:
      process.env.AUTOMATION_WORKER_BATCH_SIZE || undefined,
    AUTOMATION_WORKER_CONCURRENCY:
      process.env.AUTOMATION_WORKER_CONCURRENCY || undefined,
    AUTOMATION_POLL_INTERVAL_MS:
      process.env.AUTOMATION_POLL_INTERVAL_MS || undefined,
    AUTOMATION_LEASE_DURATION_MS:
      process.env.AUTOMATION_LEASE_DURATION_MS || undefined,
    AUTOMATION_MAX_ATTEMPTS: process.env.AUTOMATION_MAX_ATTEMPTS || undefined,
    AUTOMATION_RETRY_BASE_MS: process.env.AUTOMATION_RETRY_BASE_MS || undefined,
    AUTOMATION_RETRY_MAX_MS: process.env.AUTOMATION_RETRY_MAX_MS || undefined,
    AUTOMATION_MAX_CHAIN_DEPTH:
      process.env.AUTOMATION_MAX_CHAIN_DEPTH || undefined,
    AUTOMATION_MAX_ACTIONS: process.env.AUTOMATION_MAX_ACTIONS || undefined,
    AUTOMATION_MAX_CONDITIONS:
      process.env.AUTOMATION_MAX_CONDITIONS || undefined,
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER || undefined,
    EMAIL_DELIVERY_ENABLED: process.env.EMAIL_DELIVERY_ENABLED || undefined,
    RESEND_API_KEY: process.env.RESEND_API_KEY || undefined,
    EMAIL_FROM_ADDRESS: process.env.EMAIL_FROM_ADDRESS || undefined,
    EMAIL_REPLY_TO_ADDRESS: process.env.EMAIL_REPLY_TO_ADDRESS || undefined,
    NOTIFICATION_WORKER_BATCH_SIZE:
      process.env.NOTIFICATION_WORKER_BATCH_SIZE || undefined,
    NOTIFICATION_WORKER_CONCURRENCY:
      process.env.NOTIFICATION_WORKER_CONCURRENCY || undefined,
    NOTIFICATION_POLL_INTERVAL_MS:
      process.env.NOTIFICATION_POLL_INTERVAL_MS || undefined,
    NOTIFICATION_LEASE_DURATION_MS:
      process.env.NOTIFICATION_LEASE_DURATION_MS || undefined,
    NOTIFICATION_MAX_ATTEMPTS:
      process.env.NOTIFICATION_MAX_ATTEMPTS || undefined,
    NOTIFICATION_RETRY_BASE_MS:
      process.env.NOTIFICATION_RETRY_BASE_MS || undefined,
    NOTIFICATION_RETRY_MAX_MS:
      process.env.NOTIFICATION_RETRY_MAX_MS || undefined,
    WHATSAPP_ENABLED: process.env.WHATSAPP_ENABLED || undefined,
    WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN || undefined,
    WHATSAPP_PHONE_NUMBER_ID:
      process.env.WHATSAPP_PHONE_NUMBER_ID || undefined,
    WHATSAPP_BUSINESS_ACCOUNT_ID:
      process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || undefined,
    WHATSAPP_WEBHOOK_VERIFY_TOKEN:
      process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || undefined,
    WHATSAPP_APP_SECRET: process.env.WHATSAPP_APP_SECRET || undefined,
    RATE_LIMIT_ENABLED: process.env.RATE_LIMIT_ENABLED || undefined,
    TRUST_PROXY_HEADERS: process.env.TRUST_PROXY_HEADERS || undefined,
    LOG_LEVEL: process.env.LOG_LEVEL || undefined,
    AI_MAX_OUTPUT_TOKENS: process.env.AI_MAX_OUTPUT_TOKENS || undefined,
    AI_MAX_CONCURRENT_RUNS_PER_ORG:
      process.env.AI_MAX_CONCURRENT_RUNS_PER_ORG || undefined,
    WIDGET_SESSION_TTL_MINUTES:
      process.env.WIDGET_SESSION_TTL_MINUTES || undefined,
    DOCUMENT_STORAGE_PROVIDER:
      process.env.DOCUMENT_STORAGE_PROVIDER || undefined,
    OBJECT_STORAGE_ENDPOINT: process.env.OBJECT_STORAGE_ENDPOINT || undefined,
    OBJECT_STORAGE_REGION: process.env.OBJECT_STORAGE_REGION || undefined,
    OBJECT_STORAGE_BUCKET: process.env.OBJECT_STORAGE_BUCKET || undefined,
    OBJECT_STORAGE_ACCESS_KEY_ID:
      process.env.OBJECT_STORAGE_ACCESS_KEY_ID || undefined,
    OBJECT_STORAGE_SECRET_ACCESS_KEY:
      process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY || undefined,
    PUBLIC_APP_BASE_URL: process.env.PUBLIC_APP_BASE_URL || undefined,
    PUBLIC_TRUST_PAGES_ENABLED:
      process.env.PUBLIC_TRUST_PAGES_ENABLED || undefined,
    PUBLIC_WIDGET_ENABLED: process.env.PUBLIC_WIDGET_ENABLED || undefined,
    CONTENT_GENERATION_ENABLED:
      process.env.CONTENT_GENERATION_ENABLED || undefined,
    CONTENT_MAX_INPUT_TOKENS: process.env.CONTENT_MAX_INPUT_TOKENS || undefined,
    CONTENT_MAX_OUTPUT_TOKENS:
      process.env.CONTENT_MAX_OUTPUT_TOKENS || undefined,
    CONTENT_MAX_CONCURRENT_RUNS_PER_ORG:
      process.env.CONTENT_MAX_CONCURRENT_RUNS_PER_ORG || undefined,
    CONTENT_GENERATION_TIMEOUT_MS:
      process.env.CONTENT_GENERATION_TIMEOUT_MS || undefined,
    COMPLIANCE_PREFLIGHT_ENABLED:
      process.env.COMPLIANCE_PREFLIGHT_ENABLED || undefined,
    COMPLIANCE_AI_ADVISORY_ENABLED:
      process.env.COMPLIANCE_AI_ADVISORY_ENABLED || undefined,
    COMPLIANCE_POLICY_PACK_VERSION:
      process.env.COMPLIANCE_POLICY_PACK_VERSION || undefined,
    PUBLIC_ENQUIRIES_ENABLED:
      process.env.PUBLIC_ENQUIRIES_ENABLED || undefined,
    PUBLIC_BOOKING_ENABLED:
      process.env.PUBLIC_BOOKING_ENABLED || undefined,
    APPOINTMENT_TOKEN_EXPIRY_HOURS:
      process.env.APPOINTMENT_TOKEN_EXPIRY_HOURS || undefined,
    APPOINTMENT_MAX_HORIZON_DAYS:
      process.env.APPOINTMENT_MAX_HORIZON_DAYS || undefined,
    ANALYTICS_ENABLED: process.env.ANALYTICS_ENABLED || undefined,
    ANALYTICS_ANONYMOUS_SESSIONS_ENABLED:
      process.env.ANALYTICS_ANONYMOUS_SESSIONS_ENABLED || undefined,
    ANALYTICS_ATTRIBUTION_WINDOW_DAYS:
      process.env.ANALYTICS_ATTRIBUTION_WINDOW_DAYS || undefined,
    ANALYTICS_RETENTION_DAYS:
      process.env.ANALYTICS_RETENTION_DAYS || undefined,
    ANALYTICS_BATCH_SIZE: process.env.ANALYTICS_BATCH_SIZE || undefined,
    PLATFORM_ADMIN_ENABLED: process.env.PLATFORM_ADMIN_ENABLED || undefined,
    AUTOMATION_TEMPLATES_ENABLED:
      process.env.AUTOMATION_TEMPLATES_ENABLED || undefined,
    OPERATIONAL_MAX_RETRY_COUNT:
      process.env.OPERATIONAL_MAX_RETRY_COUNT || undefined,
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

export function getOpenAiApiKey(): string {
  const env = getEnv();
  if (!env.OPENAI_API_KEY) {
    throw new Error(
      "OPENAI_API_KEY is not configured. Set it in .env.local before generating embeddings."
    );
  }
  return env.OPENAI_API_KEY;
}
