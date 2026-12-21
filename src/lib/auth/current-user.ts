import { getDb, type Database } from "@/db";
import type { SafeUser } from "@/modules/identity/identity.schemas";
import { syncVerifiedIdentity } from "@/modules/identity/identity.service";
import { getSessionIdentity, requireSessionIdentity } from "./session";

/**
 * Resolves and synchronizes the currently authenticated application user.
 * Returns null when unauthenticated.
 */
export async function getCurrentApplicationUser(
  db: Database = getDb()
): Promise<SafeUser | null> {
  const identity = await getSessionIdentity();
  if (!identity) {
    return null;
  }
  return syncVerifiedIdentity(identity, db);
}

/**
 * Requires an authenticated, active local application user.
 * Throws UnauthenticatedError (401) if unauthenticated or ForbiddenError (403)
 * if the local user account is disabled/inactive.
 */
export async function requireCurrentApplicationUser(
  db: Database = getDb()
): Promise<SafeUser> {
  const identity = await requireSessionIdentity();
  return syncVerifiedIdentity(identity, db);
}

