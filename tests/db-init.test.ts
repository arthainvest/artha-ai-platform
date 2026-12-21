import { describe, expect, it } from "vitest";
import { getDatabaseUrl, getEnv, getTestDatabaseUrl } from "@/config/env";
import { getDb } from "@/db";

describe("environment and lazy database initialization", () => {
  it("allows importing db module without DATABASE_URL and throws only when getDb() is called", () => {
    const prev = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    try {
      expect(() => getDatabaseUrl()).toThrow(/DATABASE_URL is not configured/);
      expect(() => getDb()).toThrow(/DATABASE_URL is not configured/);
    } finally {
      if (prev !== undefined) {
        process.env.DATABASE_URL = prev;
      }
    }
  });

  it("rejects non-postgres DATABASE_URL schemes", () => {
    const prev = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "mysql://user:pass@localhost:3306/db";

    try {
      expect(() => getEnv()).toThrow(/Invalid environment configuration/);
    } finally {
      if (prev !== undefined) {
        process.env.DATABASE_URL = prev;
      } else {
        delete process.env.DATABASE_URL;
      }
    }
  });

  it("accepts valid postgresql:// URLs and validates TEST_DATABASE_URL presence", () => {
    const prevDb = process.env.DATABASE_URL;
    const prevTest = process.env.TEST_DATABASE_URL;

    process.env.DATABASE_URL =
      "postgresql://placeholder:placeholder@localhost:5432/artha_test?sslmode=require";
    delete process.env.TEST_DATABASE_URL;

    try {
      expect(getDatabaseUrl()).toContain("postgresql://");
      expect(() => getTestDatabaseUrl()).toThrow(
        /TEST_DATABASE_URL is not configured/
      );
    } finally {
      if (prevDb !== undefined) {
        process.env.DATABASE_URL = prevDb;
      } else {
        delete process.env.DATABASE_URL;
      }
      if (prevTest !== undefined) {
        process.env.TEST_DATABASE_URL = prevTest;
      }
    }
  });
});

