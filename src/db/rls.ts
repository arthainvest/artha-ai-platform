import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "./index";

export type DbTx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const orgIdSchema = z.string().uuid();

/**
 * Sets the transaction-local PostgreSQL tenant context (`app.current_org_id`)
 * using `set_config(..., true)` so pooled connections (PgBouncer/Neon) never
 * leak tenant context across requests.
 */
export async function setTransactionTenantContext(
  tx: DbTx,
  organizationId: string
): Promise<void> {
  const validOrgId = orgIdSchema.parse(organizationId);
  await tx.execute(
    sql`SELECT set_config('app.current_org_id', ${validOrgId}, true)`
  );
}

/**
 * Executes a callback inside a PostgreSQL transaction with `app.current_org_id`
 * bound to the authorized organization ID.
 */
export async function withTenantContext<T>(
  db: Database,
  organizationId: string,
  fn: (tx: DbTx) => Promise<T>
): Promise<T> {
  return db.transaction(async (tx) => {
    await setTransactionTenantContext(tx, organizationId);
    return fn(tx);
  });
}

