import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { changeLeadStatus } from "@/modules/leads/lead.service";

interface LeadStatusRouteContext {
  params: Promise<{ organizationId: string; leadId: string }>;
}

export async function POST(
  request: Request,
  context: LeadStatusRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, leadId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "leads:update"
    );
    const body = await parseJsonBody(request);
    const lead = await changeLeadStatus(authCtx, leadId, body);
    return NextResponse.json({ lead }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

