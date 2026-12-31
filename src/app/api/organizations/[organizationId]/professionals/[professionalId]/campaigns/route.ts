import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  createCampaign,
  listCampaigns,
} from "@/modules/attribution/attribution.service";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";

interface CampaignsContext {
  params: Promise<{ organizationId: string; professionalId: string }>;
}

export async function GET(
  _request: Request,
  context: CampaignsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "campaigns:read"
    );
    await enforceRateLimit({
      category: "read",
      identityParts: ["campaigns_list", authCtx.organization.id, authCtx.user.id],
    });
    const campaigns = await listCampaigns(authCtx, professionalId);
    return NextResponse.json({ campaigns }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  context: CampaignsContext
): Promise<NextResponse> {
  try {
    const { organizationId, professionalId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "campaigns:create"
    );
    await enforceRateLimit({
      category: "mutation",
      identityParts: ["campaigns_create", authCtx.organization.id, authCtx.user.id],
    });
    const body = await parseJsonBody(request);
    const campaign = await createCampaign(authCtx, professionalId, body);
    return NextResponse.json({ campaign }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

