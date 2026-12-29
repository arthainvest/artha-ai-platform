import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { requireAuthenticatedUser } from "@/modules/authorization/authorization.service";
import { listVerticalDefinitions } from "@/modules/verticals/vertical.registry";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuthenticatedUser();
    await enforceRateLimit({
      category: "read",
      identityParts: ["verticals", user.id],
    });
    const url = new URL(request.url);
    const enabledOnly = url.searchParams.get("enabledOnly") === "true";
    const verticals = listVerticalDefinitions({ enabledOnly });
    return NextResponse.json({ verticals }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

