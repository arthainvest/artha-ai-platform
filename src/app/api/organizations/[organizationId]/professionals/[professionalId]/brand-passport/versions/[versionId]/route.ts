import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getBrandPassportVersionById } from "@/modules/brand-passport/brand-passport.service";

interface BrandVersionContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    versionId: string;
  }>;
}

export async function GET(
  _request: Request,
  context: BrandVersionContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, versionId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "brand_passport:read_history"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["brand_version_get", authCtx.organization.id, authCtx.user.id],
    });
    const version = await getBrandPassportVersionById(
      authCtx,
      professionalId,
      versionId
    );
    return NextResponse.json({ version }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

