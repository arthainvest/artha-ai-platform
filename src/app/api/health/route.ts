import { NextResponse } from "next/server";
import { getEnv } from "@/config/env";
import type { HealthCheckResponse } from "@/types";

export async function GET(): Promise<NextResponse<HealthCheckResponse>> {
  const env = getEnv();

  const payload: HealthCheckResponse = {
    status: "ok",
    application: env.APP_NAME,
    version: env.APP_VERSION,
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(payload, { status: 200 });
}

