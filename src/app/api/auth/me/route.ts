import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { organizationMemberships } from "@/db/schema/memberships";
import { organizations } from "@/db/schema/organizations";
import { platformMemberships } from "@/db/schema/platform";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { requireAuthenticatedUser } from "@/modules/authorization/authorization.service";
import { withPlatformScope } from "@/modules/platform-admin/platform.auth";

export async function GET(): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser();
    if (!process.env.DATABASE_URL) {
      return NextResponse.json(
        { user, memberships: [], platformRole: null },
        { status: 200 }
      );
    }

    const db = getDb();
    const [memberships, platformRows] = await Promise.all([
      db
        .select({
          organizationId: organizations.id,
          organizationName: organizations.name,
          organizationSlug: organizations.slug,
          organizationStatus: organizations.status,
          role: organizationMemberships.role,
          membershipStatus: organizationMemberships.status,
        })
        .from(organizationMemberships)
        .innerJoin(
          organizations,
          eq(organizations.id, organizationMemberships.organizationId)
        )
        .where(eq(organizationMemberships.userId, user.id)),
      withPlatformScope(db, (tx) =>
        tx
          .select({
            role: platformMemberships.role,
            status: platformMemberships.status,
          })
          .from(platformMemberships)
          .where(eq(platformMemberships.userId, user.id))
          .limit(1)
      ),
    ]);

    const activePlatform =
      platformRows[0]?.status === "active" ? platformRows[0].role : null;

    return NextResponse.json(
      {
        user,
        memberships,
        platformRole: activePlatform,
      },
      { status: 200 }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
