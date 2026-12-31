import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createCampaignLink } from "@/modules/attribution/attribution.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface CampaignLinksContext {
  params: Promise<{
    organizationId: string;
    professionalId: string;
    campaignId: string;
  }>;
}

export async function POST(
  request: Request,
  context: CampaignLinksContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId, campaignId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "campaigns:update"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["campaign_link_create", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const link = await createCampaignLink(
      authCtx,
      professionalId,
      campaignId,
      body
    );
    return NextResponse.json({ link }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

