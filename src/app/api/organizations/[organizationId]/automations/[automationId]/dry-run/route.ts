import { NextResponse } from "next/server";
import { parseJsonBody } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { dryRunAutomationRule } from "@/modules/automations/automation.service";

interface DryRunRouteContext {
  params: Promise<{ organizationId: string; automationId: string }>;
}

export async function POST(
  request: Request,
  context: DryRunRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, automationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:read"
    );
    const body = await parseJsonBody(request);
    const result = await dryRunAutomationRule(authCtx, automationId, body);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

