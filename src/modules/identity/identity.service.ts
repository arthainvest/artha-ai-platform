import { getDb, type Database } from "@/db";
import type { VerifiedProviderIdentity } from "@/lib/auth/clerk";
import {
  ConflictError,
  ForbiddenError,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import {
  disableUserByExternalAuthId,
  upsertUserByExternalAuthId,
  type UserRecord,
} from "./identity.repository";
import { type SafeUser, verifiedIdentitySchema } from "./identity.schemas";

export function toSafeUser(user: UserRecord): SafeUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function isUniqueEmailViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const pgErr = error as { code?: string; constraint?: string };
  return (
    pgErr.code === "23505" &&
    (pgErr.constraint === "uq_users_email_lower" ||
      pgErr.constraint === undefined)
  );
}

/**
 * Synchronizes a verified Clerk identity into the local PostgreSQL users table.
 * Rejects unverified emails, incomplete identities, and disabled local users.
 */
export async function syncVerifiedIdentity(
  identity: VerifiedProviderIdentity,
  db: Database = getDb()
): Promise<SafeUser> {
  const parsed = verifiedIdentitySchema.safeParse(identity);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => issue.message)
      .join("; ");
    throw new ValidationError(message);
  }

  let user: UserRecord;
  try {
    user = await upsertUserByExternalAuthId(db, {
      externalAuthId: parsed.data.providerUserId,
      email: parsed.data.email,
      fullName: parsed.data.fullName,
    });
  } catch (error) {
    if (isUniqueEmailViolation(error)) {
      throw new ConflictError(
        "An account with this email address already exists under a different identity"
      );
    }
    throw error;
  }

  if (user.status !== "active") {
    throw new ForbiddenError("Your user account is disabled or inactive");
  }

  return toSafeUser(user);
}

/**
 * Marks a local user disabled when the external provider deletes the account.
 */
export async function deactivateIdentityByExternalId(
  externalAuthId: string,
  db: Database = getDb()
): Promise<SafeUser | null> {
  if (!externalAuthId.trim()) {
    throw new ValidationError("External auth ID is required");
  }

  const updated = await disableUserByExternalAuthId(db, externalAuthId);
  return updated ? toSafeUser(updated) : null;
}

