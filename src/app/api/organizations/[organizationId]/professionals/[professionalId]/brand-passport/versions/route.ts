import { NextResponse } from "next/server";
import { searchParamsToObject } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { listBrandPassportVersions } from "@/modules/brand-passport/brand-passport.service";

interface BrandVersionsContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  request: Request,
  context: BrandVersionsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_passport:read_history"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["brand_versions", authCtx.organization.id, authCtx.user.id],
    });
    const url = new URL(request.url);
    const result = await listBrandPassportVersions(
      authCtx,
      professionalId,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

