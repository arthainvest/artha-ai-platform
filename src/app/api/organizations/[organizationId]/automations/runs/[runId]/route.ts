import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { getAutomationRunDetails } from "@/modules/automations/automation.service";

interface RunDetailRouteContext {
  params: Promise<{ organizationId: string; runId: string }>;
}

export async function GET(
  _request: Request,
  context: RunDetailRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, runId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:read"
    );
    const result = await getAutomationRunDetails(authCtx, runId);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

