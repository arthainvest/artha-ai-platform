import { NextResponse } from "next/server";
import {
  toErrorResponse,
  ValidationError,
} from "@/modules/authorization/authorization.errors";
import { authorizeOrganizationRequest } from "@/modules/authorization/authorization.service";
import { triggerAutomationRuleManually } from "@/modules/automations/automation.service";

interface TriggerRouteContext {
  params: Promise<{ organizationId: string; automationId: string }>;
}

async function parseOptionalJson(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (!raw.trim()) {
    return {};
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new ValidationError("Request body must be valid JSON");
  }
}

export async function POST(
  request: Request,
  context: TriggerRouteContext
): Promise<NextResponse> {
  try {
    const { organizationId, automationId } = await context.params;
    const authCtx = await authorizeOrganizationRequest(
      organizationId,
      "automations:execute"
    );
    const body = await parseOptionalJson(request);
    const result = await triggerAutomationRuleManually(
      authCtx,
      automationId,
      body
    );
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

