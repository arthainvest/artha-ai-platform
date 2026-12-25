import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { pauseAutomationRule } from "@/modules/automations/automation.service";

interface PauseRouteContext {
  params: Promise<{ organizationId: string; automationId: string }>;
}

export async function POST(
  _request: Request,
  context: PauseRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, automationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:manage"
    );
    const rule = await pauseAutomationRule(authCtx, automationId);
    return NextResponse.json({ rule }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

