import { NextResponse } from "next/server";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { activateAutomationRule } from "@/modules/automations/automation.service";

interface ActivateRouteContext {
  params: Promise<{ organizationId: string; automationId: string }>;
}

export async function POST(
  _request: Request,
  context: ActivateRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, automationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:manage"
    );
    const rule = await activateAutomationRule(authCtx, automationId);
    return NextResponse.json({ rule }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

