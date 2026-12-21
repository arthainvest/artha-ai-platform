import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import {
  archiveLead,
  getLeadById,
  updateLead,
} from "@/modules/leads/lead.service";

interface LeadDetailRouteContext {
  params: Promise<{ organizationId: string; leadId: string }>;
}

export async function GET(
  _request: Request,
  context: LeadDetailRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, leadId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "leads:read"
    );
    const lead = await getLeadById(authCtx, leadId);
    return NextResponse.json({ lead }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: LeadDetailRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, leadId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "leads:update"
    );
    const body = await parseJsonBody(request);
    const lead = await updateLead(authCtx, leadId, body);
    return NextResponse.json({ lead }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: LeadDetailRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, leadId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "leads:delete"
    );
    const lead = await archiveLead(authCtx, leadId);
    return NextResponse.json({ lead }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

