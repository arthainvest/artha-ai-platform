import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getAuthorizedBrandTwinContext } from "@/modules/brand-twin/brand-twin.service";

interface BrandTwinContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: BrandTwinContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_twin:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["brand_twin_get", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const brandTwin = await getAuthorizedBrandTwinContext(
      authCtx,
      professionalId,
      {
        topic: url.searchParams.get("topic") ?? undefined,
        contentCategory: url.searchParams.get("contentCategory") ?? undefined,
        channel: url.searchParams.get("channel") ?? undefined,
        language: url.searchParams.get("language") ?? undefined,
      }
    );
    return NextResponse.json({ brandTwin }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

