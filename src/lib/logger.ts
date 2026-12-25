import { getEnv } from "@/config/env";
import { sanitizeAuditMetadata } from "@/modules/audit/audit.service";

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_PRIORITY: Readonly<Record<LogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface StructuredLogContext {
  requestId?: string;
  correlationId?: string;
  organizationId?: string;
  route?: string;
  durationMs?: number;
  workerId?: string;
  operation?: string;
  safeErrorCode?: string;
  retryCount?: number;
  [key: string]: unknown;
}

export function logStructured(
  level: LogLevel,
  message: string,
  context: StructuredLogContext = {}
): void {
  let configuredLevel: LogLevel = "info";
  try {
    configuredLevel = getEnv().LOG_LEVEL;
  } catch {
    configuredLevel = "info";
  }

  if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[configuredLevel]) {
    return;
  }

  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...sanitizeAuditMetadata(context),
  };

  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

