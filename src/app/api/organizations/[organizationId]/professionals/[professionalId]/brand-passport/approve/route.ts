import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { approveBrandPassportVersion } from "@/modules/brand-passport/brand-passport.service";

interface BrandApproveContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function POST(
  request: Request,
  context: BrandApproveContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_passport:approve"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["brand_approve", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const version = await approveBrandPassportVersion(
      authCtx,
      professionalId,
      body
    );
    return NextResponse.json({ version }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

