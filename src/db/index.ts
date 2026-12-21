import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import { getDatabaseUrl } from "../config/env";
import * as schema from "./schema/index";

export type Database = PostgresJsDatabase<typeof schema>;

export interface DatabaseClientHandle {
  db: Database;
  close: () => Promise<void>;
}

let client: Sql | undefined;
let dbInstance: Database | undefined;

/**
 * Creates a typed Drizzle PostgreSQL client for an explicit connection string.
 * Configured for standard PostgreSQL and Neon serverless/pooled connections.
 */
export function createDbClient(connectionString: string): DatabaseClientHandle {
  const isNeonOrSsl =
    connectionString.includes("neon.tech") ||
    connectionString.includes("sslmode=require");

  const sqlClient = postgres(connectionString, {
    ssl: isNeonOrSsl ? "require" : undefined,
    // Disable prepared statements for compatibility with PgBouncer / Neon poolers
    prepare: false,
    max: 10,
  });

  const db = drizzle(sqlClient, { schema });

  return {
    db,
    close: async () => {
      await sqlClient.end({ timeout: 5 });
    },
  };
}

/**
 * Lazily initializes and returns the singleton Drizzle PostgreSQL client.
 * Never opens a connection at module import time.
 */
export function getDb(): Database {
  if (dbInstance) {
    return dbInstance;
  }

  const connectionString = getDatabaseUrl();
  const isNeonOrSsl =
    connectionString.includes("neon.tech") ||
    connectionString.includes("sslmode=require");

  client = postgres(connectionString, {
    ssl: isNeonOrSsl ? "require" : undefined,
    prepare: false,
    max: 10,
  });

  dbInstance = drizzle(client, { schema });
  return dbInstance;
}

/**
 * Closes the singleton database connection pool if initialized.
 */
export async function closeDb(): Promise<void> {
  if (client) {
    await client.end({ timeout: 5 });
    client = undefined;
    dbInstance = undefined;
  }
}

export { schema };
