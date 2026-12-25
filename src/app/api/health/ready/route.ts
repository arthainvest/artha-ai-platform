import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getEnv } from "@/config/env";
import { getDb } from "@/db";

export async function GET(): Promise<NextResponse> {
  const env = getEnv();
  const timestamp = new Date().toISOString();

  let databaseStatus: "ok" | "unavailable" = "unavailable";
  if (env.DATABASE_URL) {
    try {
      const db = getDb();
      await Promise.race([
        db.execute(sql`SELECT 1`),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("DB readiness timeout")), 3000)
        ),
      ]);
      databaseStatus = "ok";
    } catch {
      databaseStatus = "unavailable";
    }
  }

  const ready = databaseStatus === "ok";
  return NextResponse.json(
    {
      status: ready ? "ready" : "not_ready",
      timestamp,
      dependencies: {
        database: databaseStatus,
        clerk: env.CLERK_SECRET_KEY ? "configured" : "unconfigured",
        anthropic: env.ANTHROPIC_API_KEY ? "configured" : "unconfigured",
        openai: env.OPENAI_API_KEY ? "configured" : "unconfigured",
        email:
          env.EMAIL_DELIVERY_ENABLED && env.EMAIL_PROVIDER !== "disabled"
            ? env.EMAIL_PROVIDER
            : "disabled",
        whatsapp: "deferred",
      },
    },
    { status: ready ? 200 : 503 }
  );
}

