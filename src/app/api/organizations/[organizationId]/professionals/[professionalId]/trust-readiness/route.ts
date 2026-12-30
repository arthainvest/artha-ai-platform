import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getProfessionalTrustReadiness } from "@/modules/trust/trusted-context.service";

interface TrustReadinessContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: TrustReadinessContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "professionals:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["trust_readiness", authCtx.organization.id, authCtx.user.id],
    });
    const readiness = await getProfessionalTrustReadiness(
      authCtx,
      professionalId
    );
    return NextResponse.json({ readiness }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

