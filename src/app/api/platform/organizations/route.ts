import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { requirePlatformActor } from "@/modules/platform-admin/platform.auth";
import { listPlatformOrganizations } from "@/modules/platform-admin/platform-admin.service";

export async function GET(): Promise<NextResponse> {
  try {
    const actor = await requirePlatformActor("platform:organizations_read");
    await enforceRateLimit({
      category: "read",
      identityParts: ["platform_orgs_list", actor.user.id],
    });
    const organizations = await listPlatformOrganizations(actor);
    return NextResponse.json({ organizations }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

