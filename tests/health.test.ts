import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { getDatabaseUrl, getEnv } from "@/config/env";

describe("GET /api/health", () => {
  it("returns HTTP 200 with structured application health metadata", async () => {
    const response = await GET();
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      status: string;
      application: string;
      version: string;
      timestamp: string;
    };

    expect(body.status).toBe("ok");
    expect(body.application).toBe("Artha AI");
    expect(body.version).toBe("0.1.0");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
    expect(body).not.toHaveProperty("database");
  });
});

describe("env configuration", () => {
  it("provides safe defaults when DATABASE_URL is not set", () => {
    const originalUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      const env = getEnv();
      expect(env.APP_NAME).toBe("Artha AI");
      expect(env.APP_VERSION).toBe("0.1.0");
      expect(() => getDatabaseUrl()).toThrow(/DATABASE_URL is not configured/);
    } finally {
      if (originalUrl !== undefined) {
        process.env.DATABASE_URL = originalUrl;
      }
    }
  });
});

