import { NextResponse } from "next/server";
import { searchParamsToObject } from "@/lib/pagination";
import { toErrorResponse } from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { listAutomationRuleRuns } from "@/modules/automations/automation.service";

interface RuleRunsRouteContext {
  params: Promise<{ organizationId: string; automationId: string }>;
}

export async function GET(
  request: Request,
  context: RuleRunsRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, automationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:read"
    );
    const url = new URL(request.url);
    const result = await listAutomationRuleRuns(
      authCtx,
      automationId,
      searchParamsToObject(url.searchParams)
    );
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

