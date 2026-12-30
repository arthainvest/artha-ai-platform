import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getBrandTwinReadiness } from "@/modules/brand-twin/brand-twin.service";

interface BrandTwinReadinessContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: BrandTwinReadinessContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_twin:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: [
        "brand_twin_readiness",
        authCtx.organization.id,
        authCtx.user.id,
      ],
    });
    const readiness = await getBrandTwinReadiness(authCtx, professionalId);
    return NextResponse.json({ readiness }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

