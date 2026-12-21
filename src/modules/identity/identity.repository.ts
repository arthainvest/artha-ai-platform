import { eq, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { users } from "@/db/schema";

export type UserRecord = typeof users.$inferSelect;

export interface UpsertExternalUserInput {
  externalAuthId: string;
  email: string;
  fullName: string;
}

export async function findUserByExternalAuthId(
  db: Database,
  externalAuthId: string
): Promise<UserRecord | null> {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.externalAuthId, externalAuthId))
    .limit(1);

  return rows[0] ?? null;
}

export async function findUserById(
  db: Database,
  userId: string
): Promise<UserRecord | null> {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return rows[0] ?? null;
}

/**
 * Atomically provisions or updates a local application user keyed strictly by
 * external_auth_id. Never links or overwrites an existing user by email alone.
 */
export async function upsertUserByExternalAuthId(
  db: Database,
  input: UpsertExternalUserInput
): Promise<UserRecord> {
  const now = new Date();
  const rows = await db
    .insert(users)
    .values({
      externalAuthId: input.externalAuthId,
      email: input.email,
      fullName: input.fullName,
      status: "active",
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: users.externalAuthId,
      targetWhere: sql`${users.externalAuthId} IS NOT NULL`,
      set: {
        email: input.email,
        fullName: input.fullName,
        updatedAt: now,
      },
    })
    .returning();

  const user = rows[0];
  if (!user) {
    throw new Error("Failed to provision local user record");
  }
  return user;
}

export async function disableUserByExternalAuthId(
  db: Database,
  externalAuthId: string
): Promise<UserRecord | null> {
  const rows = await db
    .update(users)
    .set({
      status: "disabled",
      updatedAt: new Date(),
    })
    .where(eq(users.externalAuthId, externalAuthId))
    .returning();

  return rows[0] ?? null;
}

