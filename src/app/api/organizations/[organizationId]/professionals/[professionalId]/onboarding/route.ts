import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getProfessionalOnboardingStatus } from "@/modules/brand-passport/brand-passport.service";

interface OnboardingContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: OnboardingContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "professionals:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["professional_onboarding", authCtx.organization.id, authCtx.user.id],
    });
    const onboarding = await getProfessionalOnboardingStatus(
      authCtx,
      professionalId
    );
    return NextResponse.json({ onboarding }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

