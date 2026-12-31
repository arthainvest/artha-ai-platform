import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { updateCampaign } from "@/modules/attribution/attribution.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface CampaignItemContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    campaignId: string;
  }>;
}

export async function PATCH(
  request: Request,
  context: CampaignItemContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, campaignId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "campaigns:update"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["campaigns_update", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const campaign = await updateCampaign(
      authCtx,
      professionalId,
      campaignId,
      body
    );
    return NextResponse.json({ campaign }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

