import { pathToFileURL } from "node:url";
import { getEnv } from "./env";

export interface ConfigCheckReport {
  nodeEnv: string;
  valid: boolean;
  missingRequiredForProduction: string[];
  optionalUnconfigured: string[];
}

export function runConfigCheck(): ConfigCheckReport {
  const env = getEnv();
  const requiredProdKeys: Array<[string, unknown]> = [
    ["DATABASE_URL", env.DATABASE_URL],
    ["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY],
    ["CLERK_SECRET_KEY", env.CLERK_SECRET_KEY],
    ["CLERK_WEBHOOK_SECRET", env.CLERK_WEBHOOK_SECRET],
  ];

  const optionalKeys: Array<[string, unknown]> = [
    ["TEST_DATABASE_URL", env.TEST_DATABASE_URL],
    ["ANTHROPIC_API_KEY", env.ANTHROPIC_API_KEY],
    ["OPENAI_API_KEY", env.OPENAI_API_KEY],
    ["RESEND_API_KEY", env.RESEND_API_KEY],
    ["OBJECT_STORAGE_BUCKET", env.OBJECT_STORAGE_BUCKET],
  ];

  const missingRequiredForProduction = requiredProdKeys
    .filter(([, val]) => !val)
    .map(([name]) => name);

  const optionalUnconfigured = optionalKeys
    .filter(([, val]) => !val)
    .map(([name]) => name);

  const valid =
    env.NODE_ENV !== "production" || missingRequiredForProduction.length === 0;

  return {
    nodeEnv: env.NODE_ENV,
    valid,
    missingRequiredForProduction,
    optionalUnconfigured,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const report = runConfigCheck();
  console.log(JSON.stringify(report, null, 2));
  if (!report.valid) {
    process.exitCode = 1;
  }
}

