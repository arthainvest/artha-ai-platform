import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getEnv } from "@/config/env";
import { getDb, type Database } from "@/db";
import { RateLimitError } from "@/modules/authorization/authorization.errors";

export type RateLimitCategory =
  | "read"
  | "mutation"
  | "ai_process"
  | "knowledge_search"
  | "document_upload"
  | "document_process"
  | "org_create"
  | "widget_public"
  | "communication_sensitive";

export interface RateLimitPolicy {
  limit: number;
  windowSeconds: number;
  failClosed: boolean;
}

export const RATE_LIMIT_POLICIES: Readonly<
  Record<RateLimitCategory, RateLimitPolicy>
> = {
  read: { limit: 120, windowSeconds: 60, failClosed: false },
  mutation: { limit: 60, windowSeconds: 60, failClosed: false },
  ai_process: { limit: 20, windowSeconds: 60, failClosed: true },
  knowledge_search: { limit: 40, windowSeconds: 60, failClosed: false },
  document_upload: { limit: 15, windowSeconds: 60, failClosed: true },
  document_process: { limit: 15, windowSeconds: 60, failClosed: true },
  org_create: { limit: 5, windowSeconds: 3600, failClosed: true },
  widget_public: { limit: 30, windowSeconds: 60, failClosed: true },
  communication_sensitive: { limit: 20, windowSeconds: 60, failClosed: true },
};

/**
 * Extracts client IP only when TRUST_PROXY_HEADERS=true to avoid blind
 * header spoofing.
 */
export function extractTrustedClientIp(request: Request): string {
  const env = getEnv();
  if (!env.TRUST_PROXY_HEADERS) {
    return "untrusted-proxy";
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp.slice(0, 64);
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first.slice(0, 64);
    }
  }
  return "unknown";
}

export function buildRateLimitBucketKey(
  category: RateLimitCategory,
  parts: Array<string | undefined | null>
): string {
  const raw = `${category}:${parts.filter(Boolean).join(":")}`;
  return createHash("sha256").update(raw).digest("hex");
}

/**
 * Durable PostgreSQL-backed atomic rate limiter.
 * Uses per-bucket row upserts (no single global contended row) and bounded
 * expired-row cleanup.
 */
export async function enforceRateLimit(
  input: {
    category: RateLimitCategory;
    identityParts: Array<string | undefined | null>;
  },
  db: Database = getDb()
): Promise<{ remaining: number; resetAt: Date }> {
  const env = getEnv();
  const policy = RATE_LIMIT_POLICIES[input.category];

  if (!env.RATE_LIMIT_ENABLED) {
    return {
      remaining: policy.limit,
      resetAt: new Date(Date.now() + policy.windowSeconds * 1000),
    };
  }

  const bucketKey = buildRateLimitBucketKey(
    input.category,
    input.identityParts
  );
  const now = new Date();
  const windowEndsAt = new Date(now.getTime() + policy.windowSeconds * 1000);

  try {
    const rows = await db.execute<{
      request_count: number;
      window_ends_at: Date;
    }>(sql`
      INSERT INTO rate_limits (bucket_key, category, window_start, window_ends_at, request_count, updated_at)
      VALUES (${bucketKey}, ${input.category}, ${now}, ${windowEndsAt}, 1, ${now})
      ON CONFLICT (bucket_key) DO UPDATE SET
        window_start = CASE
          WHEN rate_limits.window_ends_at <= ${now} THEN ${now}
          ELSE rate_limits.window_start
        END,
        window_ends_at = CASE
          WHEN rate_limits.window_ends_at <= ${now} THEN ${windowEndsAt}
          ELSE rate_limits.window_ends_at
        END,
        request_count = CASE
          WHEN rate_limits.window_ends_at <= ${now} THEN 1
          ELSE rate_limits.request_count + 1
        END,
        updated_at = ${now}
      RETURNING request_count, window_ends_at
    `);

    const row = Array.from(rows)[0];
    const count = row?.request_count ?? 1;
    const resetAt = row?.window_ends_at
      ? new Date(row.window_ends_at)
      : windowEndsAt;

    if (count > policy.limit) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((resetAt.getTime() - now.getTime()) / 1000)
      );
      throw new RateLimitError(retryAfterSec);
    }

    // Bounded opportunistic cleanup of expired buckets (~2% of requests)
    if (Math.random() < 0.02) {
      await db
        .execute(
          sql`DELETE FROM rate_limits WHERE id IN (SELECT id FROM rate_limits WHERE window_ends_at < ${now} LIMIT 100)`
        )
        .catch(() => undefined);
    }

    return {
      remaining: Math.max(0, policy.limit - count),
      resetAt,
    };
  } catch (error) {
    if (error instanceof RateLimitError) {
      throw error;
    }
    if (policy.failClosed) {
      throw new RateLimitError(
        policy.windowSeconds,
        "Rate-limit enforcement unavailable for protected operation"
      );
    }
    return {
      remaining: policy.limit,
      resetAt: windowEndsAt,
    };
  }
}

