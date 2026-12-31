import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { requirePlatformActor } from "@/modules/platform-admin/platform.auth";
import { assignPlatformReviewer } from "@/modules/platform-admin/platform-admin.service";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const actor = await requirePlatformActor("platform:credential_reviews_assign");
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["platform_review_assign", actor.user.id],
    });
    const body = await parseJsonBody(request);
    const assignment = await assignPlatformReviewer(actor, body);
    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

