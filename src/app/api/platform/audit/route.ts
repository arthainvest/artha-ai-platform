import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { requirePlatformActor } from "@/modules/platform-admin/platform.auth";
import { listPlatformAuditActions } from "@/modules/platform-admin/platform-admin.service";

export async function GET(): Promise<NextResponse> {
  try {
    const actor = await requirePlatformActor("platform:audit_read");
    await enforceRateLimit({
      category: "read",
      identityParts: ["platform_audit_list", actor.user.id],
    });
    const actions = await listPlatformAuditActions(actor);
    return NextResponse.json({ actions }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

