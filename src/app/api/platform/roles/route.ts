import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { requirePlatformActor } from "@/modules/platform-admin/platform.auth";
import {
  grantPlatformRole,
  revokePlatformRole,
} from "@/modules/platform-admin/platform-admin.service";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const actor = await requirePlatformActor("platform:roles_manage");
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["platform_role_grant", actor.user.id],
    });
    const body = await parseJsonBody(request);
    const membership = await grantPlatformRole(actor, body);
    return NextResponse.json({ membership }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<NextResponse> {
  try {
    const actor = await requirePlatformActor("platform:roles_manage");
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["platform_role_revoke", actor.user.id],
    });
    const body = await parseJsonBody(request);
    const membership = await revokePlatformRole(actor, body);
    return NextResponse.json({ membership }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

