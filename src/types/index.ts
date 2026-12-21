/**
 * Shared application-wide TypeScript types.
 */

export interface HealthCheckResponse {
  status: "ok";
  application: string;
  version: string;
  timestamp: string;
}

