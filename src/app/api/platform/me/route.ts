import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import {
  PLATFORM_ROLE_PERMISSIONS,
  requirePlatformActor,
} from "@/modules/platform-admin/platform.auth";

export async function GET(): Promise<NextResponse> {
  try {
    const actor = await requirePlatformActor("platform:organizations_read").catch(
      () => requirePlatformActor("platform:credential_reviews_read")
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["platform_me", actor.user.id],
    });
    return NextResponse.json(
      {
        user: actor.user,
        role: actor.role,
        permissions: Array.from(PLATFORM_ROLE_PERMISSIONS[actor.role]),
      },
      { status: 200 }
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}

