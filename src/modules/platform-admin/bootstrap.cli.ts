import { and, count, eq } from "drizzle-orm";
import { getDb, type Database } from "@/db";
import { platformMemberships } from "@/db/schema/platform";
import { users } from "@/db/schema/users";
import {
  ConflictError,
  NotFoundError,
} from "@/modules/authorization/authorization.errors";
import { withPlatformScope } from "./platform.auth";

/**
 * Operator-controlled platform administrator bootstrap.
 * Refuses to run without an explicit internal user ID, refuses to create a
 * second admin if one already exists unless explicitly requested, and never
 * relies on default passwords or email-domain auto-privilege.
 */
export async function bootstrapPlatformAdmin(
  input: { userId: string; reason: string },
  db?: Database
) {
  if (!input.userId || !input.reason || input.reason.trim().length < 8) {
    throw new Error("Explicit userId and operator reason (>= 8 chars) are required");
  }

  const database = db ?? getDb();
  return withPlatformScope(database, async (tx) => {
    const existingAdmins = await tx
      .select({ c: count() })
      .from(platformMemberships)
      .where(
        and(
          eq(platformMemberships.role, "platform_admin"),
          eq(platformMemberships.status, "active")
        )
      );

    if (Number(existingAdmins[0]?.c ?? 0) > 0) {
      throw new ConflictError(
        "An active platform_admin already exists; use /api/platform/roles to grant additional roles."
      );
    }

    const [targetUser] = await tx
      .select({ id: users.id, status: users.status })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);

    if (!targetUser || targetUser.status !== "active") {
      throw new NotFoundError("Active internal user not found for bootstrap");
    }

    const [created] = await tx
      .insert(platformMemberships)
      .values({
        userId: targetUser.id,
        role: "platform_admin",
        status: "active",
        grantedBy: null,
        grantReason: `Operator bootstrap: ${input.reason.trim()}`,
      })
      .returning();

    return created!;
  });
}

async function main() {
  const userId = process.env.BOOTSTRAP_PLATFORM_ADMIN_USER_ID;
  const reason =
    process.env.BOOTSTRAP_PLATFORM_ADMIN_REASON ?? "Initial operator bootstrap";
  if (!userId) {
    console.error("Set BOOTSTRAP_PLATFORM_ADMIN_USER_ID before running bootstrap.");
    process.exit(1);
  }
  const membership = await bootstrapPlatformAdmin({ userId, reason });
  console.log(
    JSON.stringify({
      bootstrapped: true,
      membershipId: membership.id,
      userId: membership.userId,
      role: membership.role,
    })
  );
  process.exit(0);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : "Bootstrap failed");
    process.exit(1);
  });
}

